# SpaceTime Sandbox

A real-time, interactive relativistic ray-tracer built with Python, **ModernGL**, **GLFW**, and **GLSL 330 core**. It integrates null geodesics on the GPU using 4th-order Runge–Kutta (RK4) across three classic spacetime metrics: **Schwarzschild**, **Kerr**, and **Morris–Thorne**.

## Features

- **Schwarzschild Black Hole (`1`)** — Cartesian null geodesic RK4 integration ($\ddot{\vec{r}} = -\frac{3}{2} r_s \frac{h^2}{r^5} \vec{r}$), exact ISCO ($3 r_s$), gravitational redshift, and Doppler beaming.
- **Kerr Black Hole (`2`)** — Singularity-free **Cartesian Kerr–Schild** Hamiltonian RK4 integration with live dimensionless spin ($a_* \in [-0.99, +0.99]$), asymmetric D-shaped shadow, frame dragging, Bardeen–Press–Teukolsky ISCO shift, and exact GR redshift.
- **Morris–Thorne Wormhole (`3`)** — Traversable wormhole connecting two distinct procedural universes (cool blue-indigo **Universe A** and warm amber-crimson **Universe B**) with adjustable throat length, Einstein rings, and **interactive 360° Free-Look traversal**.
- **Visuals & Performance** — Seamless $2\pi$-periodic domain-warped FBM accretion disk, ACES filmic tone mapping, offscreen FBO resolution scaling (`1.0x` / `0.75x` / `0.55x`), and live GLSL hot-reloading.

## Setup

1. Clone the repository:
   ```bash
   git clone [https://github.com/sohomnandi/SpaceTime-Sandbox.git](https://github.com/sohomnandi/SpaceTime-Sandbox.git)
   cd SpaceTime-Sandbox
   ```

2. Install dependencies:
   ```bash
   pip install -r requirements.txt
   ```
   *(Requires `moderngl`, `glfw`, and `numpy`.)*

3. Run the sandbox:
   ```bash
   python main.py
   ```

## Controls

| Input | Action |
| :--- | :--- |
| **`1` / `2` / `3`** | Switch metric: Schwarzschild / Kerr / Morris–Thorne |
| **Left Drag** | Orbit camera (360° Free-Look during wormhole flight) |
| **Right Drag** | Pan view (orbit around throat during wormhole flight) |
| **Scroll / `W` `S`** | Zoom in/out (manual throttle during wormhole flight) |
| **Arrow Keys** | Orbit around wormhole in Free-Look / Traversal |
| **`Q` / `E`** | Roll camera |
| **`[` / `]`** | Adjust Kerr spin $a_*$ or wormhole throat length |
| **`+` / `-`** | Scale event horizon / throat radius |
| **`Space`** | Start / pause / resume wormhole flight (or pause disk rotation) |
| **`T`** | Start wormhole flight (press again mid-flight to reverse) |
| **`L`** | Toggle Free-Look mode (Morris–Thorne) |
| **`C`** | Re-center gaze onto the wormhole |
| **`D`** | Toggle accretion disk |
| **`B`** | Toggle bloom / photon-ring glow |
| **`O`** | Toggle pole-to-pole auto-orbit |
| **`Z`** | Cycle render scale (`1.0x` / `0.75x` / `0.55x`) |
| **`H`** | Hot-reload `spacetime.vert` / `spacetime.frag` |
| **`F` / `F11`** | Toggle fullscreen |
| **`V`** | Toggle VSync |
| **`R`** | Reset camera & parameters |
| **`Esc`** | Quit |

## Project Structure

```text
SpaceTime-Sandbox/
├── main.py            # GLFW window, input handling, FBO scaling & uniforms
├── spacetime.vert     # Fullscreen quad vertex shader
├── spacetime.frag     # RK4 geodesic integrators & procedural shading
└── requirements.txt   # Python dependencies
```
