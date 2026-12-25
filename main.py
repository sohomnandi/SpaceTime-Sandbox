import math
from pathlib import Path

import glfw
import moderngl
import numpy as np
import sys
from pathlib import Path

def get_base_dir() -> Path:
    if getattr(sys, "frozen", False):
        return Path(sys._MEIPASS)
    return Path(__file__).resolve().parent

BASE_DIR = get_base_dir()
VERT_PATH = BASE_DIR / "spacetime.vert"
FRAG_PATH = BASE_DIR / "spacetime.frag"
ICON_PATH = BASE_DIR / "icon.png"

BLIT_VERT = """
#version 330 core
layout(location = 0) in vec3 pos;
out vec2 vUV;
void main() {
    vUV = pos.xy * 0.5 + 0.5;
    gl_Position = vec4(pos, 1.0);
}
"""

BLIT_FRAG = """
#version 330 core
in vec2 vUV;
out vec4 fragColor;
uniform sampler2D uTex;
void main() {
    fragColor = texture(uTex, vUV);
}
"""

METRIC_NAMES = ("Schwarzschild", "Kerr", "Morris-Thorne")
RENDER_SCALES = (1.0, 0.75, 0.55)


def wrap_angle(a: float) -> float:
    return (a + math.pi) % (2.0 * math.pi) - math.pi


def load_main_program(ctx: moderngl.Context, vbo: moderngl.Buffer):
    try:
        vert_src = VERT_PATH.read_text(encoding="utf-8")
        frag_src = FRAG_PATH.read_text(encoding="utf-8")
        prog = ctx.program(vertex_shader=vert_src, fragment_shader=frag_src)
        vao = ctx.simple_vertex_array(prog, vbo, "pos")
        return prog, vao
    except Exception as exc:
        print(f"[Shader Error]\n{exc}")
        return None, None


def set_uniform(prog: moderngl.Program, name: str, value):
    if name in prog:
        prog[name].value = value


def make_render_target(ctx: moderngl.Context, w: int, h: int):
    tex = ctx.texture((w, h), 4)
    tex.filter = (moderngl.LINEAR, moderngl.LINEAR)
    tex.repeat_x = False
    tex.repeat_y = False
    fbo = ctx.framebuffer(color_attachments=[tex])
    return tex, fbo


def print_controls():
    print(
        "\n=== Spacetime Geodesic Viewer ===\n"
        "  1 / 2 / 3      : Schwarzschild / Kerr / Morris-Thorne\n"
        "  Left Drag      : Orbit camera  (Free-Look 360 deg during wormhole flight)\n"
        "  Right Drag     : Pan camera    (Orbit around wormhole during flight/Free-Look)\n"
        "  Arrow Keys     : Orbit around wormhole during flight/Free-Look\n"
        "  Scroll / W S   : Zoom in/out   (Fly forward/back through throat during flight)\n"
        "  Q / E          : Roll camera\n"
        "  [ / ]          : Kerr spin (a*)  |  Wormhole throat length\n"
        "  + / -          : Scale event horizon / throat radius\n"
        "  T              : Traverse wormhole (press again mid-flight to reverse)\n"
        "  L              : Toggle Free-Look mode (Morris-Thorne)\n"
        "  C              : Re-center camera view onto wormhole\n"
        "  Space          : Pause/resume wormhole flight (or disk rotation)\n"
        "  D              : Toggle accretion disk\n"
        "  B              : Toggle bloom / photon-ring glow\n"
        "  O              : Toggle pole-to-pole auto-orbit\n"
        "  Z              : Cycle render resolution scale (1.0 / 0.75 / 0.55)\n"
        "  H              : Hot-reload GLSL shaders\n"
        "  F / F11        : Toggle fullscreen\n"
        "  V              : Toggle VSync\n"
        "  R              : Reset camera & parameters\n"
        "  Esc            : Quit\n"
    )


def main():
    if not glfw.init():
        raise RuntimeError("Failed to initialize GLFW")

    glfw.window_hint(glfw.CONTEXT_VERSION_MAJOR, 3)
    glfw.window_hint(glfw.CONTEXT_VERSION_MINOR, 3)
    glfw.window_hint(glfw.OPENGL_PROFILE, glfw.OPENGL_CORE_PROFILE)
    glfw.window_hint(glfw.OPENGL_FORWARD_COMPAT, glfw.TRUE)

    window = glfw.create_window(1280, 720, "Spacetime Geodesic Viewer", None, None)
    if not window:
        glfw.terminate()
        raise RuntimeError("Failed to create GLFW window")
    if ICON_PATH.exists():
        try:
            from PIL import Image
            img = Image.open(ICON_PATH).convert("RGBA")
            sizes = [(16, 16), (32, 32), (48, 48), (64, 64), (256, 256)]
            icons = [img.resize(s, Image.Resampling.LANCZOS) for s in sizes]
            glfw.set_window_icon(window, len(icons), icons)
        except Exception as exc:
            print(f"[Icon Warning] {exc}")

    glfw.make_context_current(window)
    glfw.swap_interval(1)

    ctx = moderngl.create_context()

    quad = np.array([
        -1.0, -1.0, 0.0,
         1.0, -1.0, 0.0,
        -1.0,  1.0, 0.0,
         1.0,  1.0, 0.0,
    ], dtype="f4")
    vbo = ctx.buffer(quad.tobytes())

    prog, vao = load_main_program(ctx, vbo)
    if prog is None:
        glfw.terminate()
        return

    blit_prog = ctx.program(vertex_shader=BLIT_VERT, fragment_shader=BLIT_FRAG)
    blit_vao = ctx.simple_vertex_array(blit_prog, vbo, "pos")

    state = {
        "metric": 1,  # 0=Schwarzschild, 1=Kerr, 2=Morris-Thorne
        "yaw": 0.45,
        "pitch": 0.14,
        "zoom": 14.0,
        "roll": 0.0,
        "pan": [0.0, 0.0],
        "horizon": 1.0,
        "spin": 0.90,
        "throat_len": 0.6,

        "target_yaw": 0.45,
        "target_pitch": 0.14,
        "target_zoom": 14.0,
        "target_roll": 0.0,
        "target_pan": [0.0, 0.0],
        "target_horizon": 1.0,
        "target_spin": 0.90,
        "target_throat_len": 0.6,

        # Morris-Thorne traversal & free-look state
        "wh_side": 1.0,
        "wh_l": 14.0,
        "target_wh_l": 14.0,
        "traversing": False,
        "traverse_paused": False,
        "traverse_dir": -1.0,
        "traverse_target_l": -14.0,
        "free_look": False,
        "user_looked": False,
        "look_yaw": 0.0,
        "look_pitch": 0.0,
        "target_look_yaw": 0.0,
        "target_look_pitch": 0.0,

        "show_disk": True,
        "bloom": True,
        "auto_orbit": False,
        "orbit_time": 0.45,
        "sim_time": 0.0,
        "paused": False,
        "vsync": True,
        "fullscreen": False,
        "win_rect": (100, 100, 1280, 720),
        "scale_idx": 1,
        "reload_requested": False,

        "left_drag": False,
        "right_drag": False,
        "last_x": 0.0,
        "last_y": 0.0,
    }

    def in_wh_freelook() -> bool:
        return state["metric"] == 2 and (state["traversing"] or state["free_look"])

    def center_look(exit_freelook: bool = False):
        state["look_yaw"] = wrap_angle(state["look_yaw"])
        state["target_look_yaw"] = 0.0
        state["target_look_pitch"] = 0.0
        state["target_roll"] = 0.0
        if exit_freelook and not state["traversing"]:
            state["free_look"] = False

    def switch_metric(idx: int):
        state["metric"] = idx
        state["traversing"] = False
        state["traverse_paused"] = False
        state["free_look"] = False
        state["user_looked"] = False
        state["look_yaw"] = 0.0
        state["target_look_yaw"] = 0.0
        state["look_pitch"] = 0.0
        state["target_look_pitch"] = 0.0
        if idx == 2:
            state["show_disk"] = False
            state["target_zoom"] = max(state["target_zoom"], 8.0)
            state["zoom"] = max(state["zoom"], 8.0)
            state["wh_l"] = state["wh_side"] * state["zoom"]
            state["target_wh_l"] = state["wh_l"]
        else:
            state["show_disk"] = True

    def mouse_button_cb(win, button, action, mods):
        x, y = glfw.get_cursor_pos(win)
        state["last_x"], state["last_y"] = x, y
        if button == glfw.MOUSE_BUTTON_LEFT:
            state["left_drag"] = (action == glfw.PRESS)
            if state["left_drag"]:
                state["auto_orbit"] = False
        elif button == glfw.MOUSE_BUTTON_RIGHT:
            state["right_drag"] = (action == glfw.PRESS)

    def cursor_pos_cb(win, xpos, ypos):
        dx = xpos - state["last_x"]
        dy = ypos - state["last_y"]
        state["last_x"], state["last_y"] = xpos, ypos

        if in_wh_freelook():
            if state["left_drag"]:
                # Free-look 360 deg around the camera
                state["target_look_yaw"] -= dx * 0.005
                state["target_look_pitch"] = max(-1.54, min(1.54, state["target_look_pitch"] + dy * 0.005))
                if state["traversing"]:
                    state["user_looked"] = True
            elif state["right_drag"]:
                # Move/orbit camera position around the wormhole sphere
                state["target_yaw"] -= dx * 0.005
                state["target_pitch"] = max(-1.54, min(1.54, state["target_pitch"] + dy * 0.005))
        else:
            if state["left_drag"]:
                state["target_yaw"] -= dx * 0.005
                state["target_pitch"] = max(-1.54, min(1.54, state["target_pitch"] + dy * 0.005))
            elif state["right_drag"]:
                state["target_pan"][0] -= dx * 0.0015
                state["target_pan"][1] += dy * 0.0015

    def scroll_cb(win, xoffset, yoffset):
        if state["metric"] == 2 and state["traversing"]:
            # Nudge forward/backward along the wormhole throat live
            state["target_wh_l"] = max(
                -42.0, min(42.0, state["target_wh_l"] + state["traverse_dir"] * yoffset * 1.4)
            )
            return
        min_z = 2.0 * state["target_horizon"] if state["metric"] != 2 else 1.5
        state["target_zoom"] = max(min_z, min(42.0, state["target_zoom"] - yoffset * 0.9))

    def key_cb(win, key, scancode, action, mods):
        if action != glfw.PRESS:
            return
        if key == glfw.KEY_ESCAPE:
            glfw.set_window_should_close(win, True)
        elif key == glfw.KEY_1:
            switch_metric(0)
        elif key == glfw.KEY_2:
            switch_metric(1)
        elif key == glfw.KEY_3:
            switch_metric(2)
        elif key == glfw.KEY_SPACE:
            if state["metric"] == 2 and state["traversing"]:
                state["traverse_paused"] = not state["traverse_paused"]
            else:
                state["paused"] = not state["paused"]
        elif key == glfw.KEY_D:
            state["show_disk"] = not state["show_disk"]
        elif key == glfw.KEY_B:
            state["bloom"] = not state["bloom"]
        elif key == glfw.KEY_O:
            state["auto_orbit"] = not state["auto_orbit"]
            if state["auto_orbit"]:
                state["orbit_time"] = state["yaw"]
        elif key == glfw.KEY_Z:
            state["scale_idx"] = (state["scale_idx"] + 1) % len(RENDER_SCALES)
        elif key == glfw.KEY_L:
            if state["metric"] == 2 and not state["traversing"]:
                state["free_look"] = not state["free_look"]
                if not state["free_look"]:
                    center_look(exit_freelook=True)
        elif key == glfw.KEY_C:
            if state["metric"] == 2:
                center_look(exit_freelook=True)
        elif key == glfw.KEY_T:
            if state["metric"] == 2:
                dest_dist = max(state["zoom"], 8.0)
                if not state["traversing"]:
                    state["traversing"] = True
                    state["traverse_paused"] = False
                    state["free_look"] = True
                    state["user_looked"] = False
                    state["auto_orbit"] = False
                    state["traverse_dir"] = -state["wh_side"]
                    state["traverse_target_l"] = -state["wh_side"] * dest_dist
                    state["target_wh_l"] = state["wh_l"]
                else:
                    # Reverse flight direction mid-traversal
                    state["traverse_dir"] = -state["traverse_dir"]
                    state["traverse_target_l"] = state["traverse_dir"] * dest_dist
                    state["traverse_paused"] = False
        elif key == glfw.KEY_R:
            state["target_yaw"] = 0.45
            state["target_pitch"] = 0.14
            state["target_zoom"] = 14.0
            state["target_roll"] = 0.0
            state["target_pan"] = [0.0, 0.0]
            state["target_horizon"] = 1.0
            state["target_spin"] = 0.90
            state["target_throat_len"] = 0.6
            state["wh_side"] = 1.0
            state["wh_l"] = 14.0
            state["target_wh_l"] = 14.0
            state["traversing"] = False
            state["traverse_paused"] = False
            state["free_look"] = False
            state["user_looked"] = False
            state["look_yaw"] = 0.0
            state["target_look_yaw"] = 0.0
            state["look_pitch"] = 0.0
            state["target_look_pitch"] = 0.0
            state["auto_orbit"] = False
        elif key == glfw.KEY_V:
            state["vsync"] = not state["vsync"]
            glfw.swap_interval(1 if state["vsync"] else 0)
        elif key == glfw.KEY_H:
            state["reload_requested"] = True
        elif key in (glfw.KEY_F, glfw.KEY_F11):
            if not state["fullscreen"]:
                x, y = glfw.get_window_pos(win)
                w, h = glfw.get_window_size(win)
                state["win_rect"] = (x, y, w, h)
                mon = glfw.get_primary_monitor()
                mode = glfw.get_video_mode(mon)
                glfw.set_window_monitor(win, mon, 0, 0, mode.size.width, mode.size.height, mode.refresh_rate)
                state["fullscreen"] = True
            else:
                x, y, w, h = state["win_rect"]
                glfw.set_window_monitor(win, None, x, y, w, h, 0)
                state["fullscreen"] = False

    glfw.set_mouse_button_callback(window, mouse_button_cb)
    glfw.set_cursor_pos_callback(window, cursor_pos_cb)
    glfw.set_scroll_callback(window, scroll_cb)
    glfw.set_key_callback(window, key_cb)

    print_controls()

    fbo_tex, fbo = None, None
    fbo_size = (0, 0)

    prev_t = glfw.get_time()
    fps_timer = prev_t
    frame_count = 0

    while not glfw.window_should_close(window):
        glfw.poll_events()

        now = glfw.get_time()
        dt = min(now - prev_t, 0.1)
        prev_t = now

        if state["reload_requested"]:
            state["reload_requested"] = False
            new_prog, new_vao = load_main_program(ctx, vbo)
            if new_prog is not None:
                vao.release()
                prog.release()
                prog, vao = new_prog, new_vao
                print("[Shaders Reloaded]")

        # Roll works in all modes, including during wormhole traversal
        if glfw.get_key(window, glfw.KEY_Q) == glfw.PRESS:
            state["target_roll"] += 1.4 * dt
        if glfw.get_key(window, glfw.KEY_E) == glfw.PRESS:
            state["target_roll"] -= 1.4 * dt

        # Radial movement: manual throttle during wormhole traversal, zoom otherwise
        if state["metric"] == 2 and state["traversing"]:
            if glfw.get_key(window, glfw.KEY_W) == glfw.PRESS:
                state["target_wh_l"] = max(-42.0, min(42.0, state["target_wh_l"] + state["traverse_dir"] * 9.0 * dt))
            if glfw.get_key(window, glfw.KEY_S) == glfw.PRESS:
                state["target_wh_l"] = max(-42.0, min(42.0, state["target_wh_l"] - state["traverse_dir"] * 9.0 * dt))
        else:
            min_z = 2.0 * state["target_horizon"] if state["metric"] != 2 else 1.5
            if glfw.get_key(window, glfw.KEY_W) == glfw.PRESS:
                state["target_zoom"] = max(min_z, state["target_zoom"] - 8.5 * dt)
            if glfw.get_key(window, glfw.KEY_S) == glfw.PRESS:
                state["target_zoom"] = min(42.0, state["target_zoom"] + 8.5 * dt)

        # Arrow keys orbit position around wormhole while in Free-Look / Traversal
        if in_wh_freelook():
            if glfw.get_key(window, glfw.KEY_LEFT) == glfw.PRESS:
                state["target_yaw"] += 1.3 * dt
            if glfw.get_key(window, glfw.KEY_RIGHT) == glfw.PRESS:
                state["target_yaw"] -= 1.3 * dt
            if glfw.get_key(window, glfw.KEY_UP) == glfw.PRESS:
                state["target_pitch"] = min(1.54, state["target_pitch"] + 1.3 * dt)
            if glfw.get_key(window, glfw.KEY_DOWN) == glfw.PRESS:
                state["target_pitch"] = max(-1.54, state["target_pitch"] - 1.3 * dt)

        if glfw.get_key(window, glfw.KEY_EQUAL) == glfw.PRESS or glfw.get_key(window, glfw.KEY_KP_ADD) == glfw.PRESS:
            state["target_horizon"] = min(2.5, state["target_horizon"] + 0.55 * dt)
        if glfw.get_key(window, glfw.KEY_MINUS) == glfw.PRESS or glfw.get_key(window, glfw.KEY_KP_SUBTRACT) == glfw.PRESS:
            state["target_horizon"] = max(0.35, state["target_horizon"] - 0.55 * dt)

        if glfw.get_key(window, glfw.KEY_RIGHT_BRACKET) == glfw.PRESS:
            if state["metric"] == 1:
                state["target_spin"] = min(0.99, state["target_spin"] + 0.55 * dt)
            elif state["metric"] == 2:
                state["target_throat_len"] = min(4.5, state["target_throat_len"] + 1.4 * dt)
        if glfw.get_key(window, glfw.KEY_LEFT_BRACKET) == glfw.PRESS:
            if state["metric"] == 1:
                state["target_spin"] = max(-0.99, state["target_spin"] - 0.55 * dt)
            elif state["metric"] == 2:
                state["target_throat_len"] = max(0.0, state["target_throat_len"] - 1.4 * dt)

        if not state["paused"]:
            state["sim_time"] += dt

        if state["auto_orbit"] and not state["traversing"]:
            state["orbit_time"] += dt * 0.45
            state["target_yaw"] = state["orbit_time"]
            state["target_pitch"] = math.sin(state["orbit_time"] * 0.5) * 1.48

        # Morris-Thorne cruise flight update
        if state["metric"] == 2:
            if state["traversing"]:
                if not state["traverse_paused"]:
                    cruise_speed = 6.0
                    dist_left = (state["traverse_target_l"] - state["target_wh_l"]) * state["traverse_dir"]
                    if dist_left > cruise_speed * dt:
                        state["target_wh_l"] += state["traverse_dir"] * cruise_speed * dt
                    else:
                        if dist_left > 0.0:
                            state["target_wh_l"] = state["traverse_target_l"]
                        if abs(state["wh_l"] - state["target_wh_l"]) < 0.08:
                            state["traversing"] = False
                            # Exact zero-snap handoff if we crossed into the opposite universe
                            if state["wh_l"] * state["wh_side"] < 0.0:
                                state["wh_side"] = -state["wh_side"]
                                state["yaw"] += math.pi
                                state["target_yaw"] += math.pi
                                state["pitch"] = -state["pitch"]
                                state["target_pitch"] = -state["target_pitch"]
                                new_ly = wrap_angle(state["look_yaw"] - math.pi)
                                shift = new_ly - state["look_yaw"]
                                state["look_yaw"] += shift
                                state["target_look_yaw"] += shift
                            state["zoom"] = max(1.5, min(42.0, abs(state["wh_l"])))
                            state["target_zoom"] = state["zoom"]
                            if not state["user_looked"]:
                                state["target_look_yaw"] = 0.0
                                state["target_look_pitch"] = 0.0
                                state["free_look"] = False
            else:
                state["target_wh_l"] = state["wh_side"] * state["target_zoom"]

        # Smooth damping
        smooth = 1.0 - math.exp(-10.0 * dt)
        state["yaw"]        += (state["target_yaw"]        - state["yaw"])        * smooth
        state["pitch"]      += (state["target_pitch"]      - state["pitch"])      * smooth
        state["zoom"]       += (state["target_zoom"]       - state["zoom"])       * smooth
        state["roll"]       += (state["target_roll"]       - state["roll"])       * smooth
        state["horizon"]    += (state["target_horizon"]    - state["horizon"])    * smooth
        state["spin"]       += (state["target_spin"]       - state["spin"])       * smooth
        state["throat_len"] += (state["target_throat_len"] - state["throat_len"]) * smooth
        state["pan"][0]     += (state["target_pan"][0]     - state["pan"][0])     * smooth
        state["pan"][1]     += (state["target_pan"][1]     - state["pan"][1])     * smooth
        state["wh_l"]       += (state["target_wh_l"]       - state["wh_l"])       * smooth
        state["look_yaw"]   += (state["target_look_yaw"]   - state["look_yaw"])   * smooth
        state["look_pitch"] += (state["target_look_pitch"] - state["look_pitch"]) * smooth

        fb_w, fb_h = glfw.get_framebuffer_size(window)
        if fb_w == 0 or fb_h == 0:
            continue

        scale = RENDER_SCALES[state["scale_idx"]]
        rw = max(1, int(fb_w * scale))
        rh = max(1, int(fb_h * scale))

        if (rw, rh) != fbo_size:
            if fbo is not None:
                fbo.release()
                fbo_tex.release()
            fbo_tex, fbo = make_render_target(ctx, rw, rh)
            fbo_size = (rw, rh)

        fbo.use()
        ctx.viewport = (0, 0, rw, rh)
        ctx.clear(0.0, 0.0, 0.0)

        set_uniform(prog, "iResolution", (float(rw), float(rh)))
        set_uniform(prog, "iTime", state["sim_time"])
        set_uniform(prog, "uMetric", state["metric"])
        set_uniform(prog, "uYaw", state["yaw"])
        set_uniform(prog, "uPitch", state["pitch"])
        set_uniform(prog, "uZoom", state["zoom"])
        set_uniform(prog, "uRoll", state["roll"])
        set_uniform(prog, "uPan", tuple(state["pan"]))
        set_uniform(prog, "uHorizon", state["horizon"])
        set_uniform(prog, "uSpin", state["spin"])
        set_uniform(prog, "uThroatLen", state["throat_len"])
        set_uniform(prog, "uWormholeL", state["wh_l"])
        set_uniform(prog, "uWormholeSide", state["wh_side"])
        set_uniform(prog, "uLookYaw", state["look_yaw"])
        set_uniform(prog, "uLookPitch", state["look_pitch"])
        set_uniform(prog, "uShowDisk", 1 if state["show_disk"] else 0)
        set_uniform(prog, "uBloom", 1 if state["bloom"] else 0)

        vao.render(moderngl.TRIANGLE_STRIP)

        ctx.screen.use()
        ctx.viewport = (0, 0, fb_w, fb_h)
        fbo_tex.use(location=0)
        set_uniform(blit_prog, "uTex", 0)
        blit_vao.render(moderngl.TRIANGLE_STRIP)

        glfw.swap_buffers(window)

        frame_count += 1
        if now - fps_timer >= 0.4:
            fps = frame_count / (now - fps_timer)
            m_name = METRIC_NAMES[state["metric"]]
            if state["metric"] == 0:
                extra = f"Rs={state['horizon']:.2f}"
            elif state["metric"] == 1:
                extra = f"Rs={state['horizon']:.2f} | a*={state['spin']:+.2f}"
            else:
                if abs(state["wh_l"]) <= state["throat_len"] + 0.35:
                    univ = "THROAT"
                else:
                    univ = "Univ A" if state["wh_l"] >= 0.0 else "Univ B"
                cam_mode = "Free-Look" if in_wh_freelook() else "Orbit"
                if state["traversing"] and state["traverse_paused"]:
                    cam_mode += " [PAUSED]"
                extra = f"{univ} | l={state['wh_l']:+.1f} | {cam_mode} | L={state['throat_len']:.2f}"
            glfw.set_window_title(
                window,
                f"[{m_name}] {fps:.1f} FPS | {scale:.2f}x | r={state['zoom']:.1f} | {extra}"
            )
            fps_timer = now
            frame_count = 0

    if fbo is not None:
        fbo.release()
        fbo_tex.release()
    blit_vao.release()
    blit_prog.release()
    vao.release()
    vbo.release()
    prog.release()
    glfw.terminate()


if __name__ == "__main__":
    main()