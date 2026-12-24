#version 330 core
out vec4 fragColor;
uniform vec2 iResolution;
uniform float iTime;
uniform float keyLeft;
uniform float keyRight;
uniform float keyUp;
uniform float keyDown;

#define MAX_STEPS 300
#define EVENT_HORIZON 1.0

mat2 rot(float a) {
    float s = sin(a); float c = cos(a);
    return mat2(c, -s, s, c);
}

float hash(vec2 p) { 
    return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); 
}

float noise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i + vec2(0.,0.)), hash(i + vec2(1.,0.)), f.x),
               mix(hash(i + vec2(0.,1.)), hash(i + vec2(1.,1.)), f.x), f.y);
}

float fbm(vec2 p) {
    float v = 0.0; float a = 0.5; mat2 r = rot(0.5);
    for(int i = 0; i < 5; i++) { 
        v += a * noise(p); 
        p = p * 2.0 * r; 
        a *= 0.5; 
    }
    return v;
}

void main() {
    vec2 res = max(iResolution, vec2(1.0)); 
    vec2 uv = (gl_FragCoord.xy - 0.5 * res.xy) / res.y;
    float moveX = keyRight - keyLeft;
    float moveY = keyUp - keyDown;
    float yaw = (-iTime * 0.1) + (moveX * 1.5); 
    float pitch = clamp(0.15 + (moveY * 1.0), -1.4, 1.4); 
    float camDist = 24.0;
    vec3 ro = vec3(camDist * cos(pitch) * sin(yaw), camDist * sin(pitch), camDist * cos(pitch) * cos(yaw));
    vec3 ta = vec3(0.0);
    vec3 ww = normalize(ta - ro);
    vec3 uu = normalize(cross(ww, vec3(0.0, 1.0, 0.0)));
    vec3 vv = cross(uu, ww);
    uv.x -= 0.3; 
    vec3 rd = normalize(uv.x * uu + uv.y * vv + 1.2 * ww);
    vec3 p = ro; vec3 v = rd;
    float h2 = dot(cross(p, v), cross(p, v));
    vec3 accumCol = vec3(0.0);
    float accumAlpha = 0.0;
    float atmosphericGlow = 0.0; 
    for(int i = 0; i < MAX_STEPS; i++) {
        float r2 = dot(p, p);
        if (r2 < EVENT_HORIZON * EVENT_HORIZON) break; 
        if (r2 > 600.0) break; 
        float r = sqrt(r2);
        float dt = 0.03 * r; 
        vec3 p_next = p + v * dt;
        vec3 accel = -1.5 * EVENT_HORIZON * h2 / (r2 * r2 * r) * p;
        vec3 v_next = v + accel * dt;
        if (r > 2.6 && r < 18.0) {
            float distToEquator = abs(p.y);
            atmosphericGlow += exp(-distToEquator * 3.0) * (0.015 / r);
        }
        if (p.y * p_next.y <= 0.0) { 
            float t = abs(p.y) / (abs(p.y) + abs(p_next.y) + 0.00001);
            vec3 hit_p = mix(p, p_next, t);
            float hit_r = length(hit_p);
            if (hit_r > 2.6 && hit_r < 18.0) { 
                float orbitSpeed = sqrt(EVENT_HORIZON / (2.0 * hit_r - EVENT_HORIZON));
                vec3 orbitVel = normalize(vec3(-hit_p.z, 0.0, hit_p.x)) * orbitSpeed;
                float doppler = 1.0 + dot(v, orbitVel) * 2.2;
                doppler = clamp(doppler, 0.05, 5.0);
                float beaming = pow(doppler, 4.0); 
                vec2 diskUV = hit_p.xz;
                float angleOffset = -iTime * orbitSpeed; 
                mat2 diskRot = rot(angleOffset);
                float noiseVal = fbm(diskUV * diskRot * 2.0);
                float dust = smoothstep(0.0, 1.0, noiseVal); 
                float falloff = smoothstep(2.6, 3.2, hit_r) * smoothstep(18.0, 7.0, hit_r);
                vec3 tempCol = mix(vec3(1.0, 0.3, 0.05), vec3(1.0, 0.8, 0.4), smoothstep(10.0, 4.0, hit_r)); 
                tempCol = mix(tempCol, vec3(1.0, 1.0, 1.0), smoothstep(4.0, 2.6, hit_r)); 
                float alpha = falloff * dust * 0.8;
                vec3 emission = tempCol * beaming * alpha * 12.0; 
                accumCol += emission * (1.0 - accumAlpha);
                accumAlpha += alpha * (1.0 - accumAlpha);
                if (accumAlpha > 0.99) break; 
            }
        }
        p = p_next; v = v_next;
    }
    if (dot(p, p) > 600.0 && accumAlpha < 0.99) {
        vec3 bgDir = normalize(v);
        float stars = pow(fract(sin(dot(bgDir, vec3(12.9898, 78.233, 45.164))) * 43758.5453), 200.0);
        accumCol += vec3(stars) * (1.0 - accumAlpha);
    }
    float globalDoppler = 1.0 + v.x * 0.5;
    accumCol += vec3(1.0, 0.6, 0.2) * atmosphericGlow * globalDoppler * 3.5 * (1.0 - accumAlpha);
    accumCol = accumCol * 0.6;
    accumCol = (accumCol * (2.51 * accumCol + 0.03)) / (accumCol * (2.43 * accumCol + 0.59) + 0.14);
    fragColor = vec4(accumCol, 1.0);
}