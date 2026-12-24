#version 330 core

out vec4 fragColor;

uniform vec2 iResolution;
uniform float iTime;

#define MAX_STEPS 300
#define EVENT_HORIZON 1.0

mat2 rot(float a) {
    float s = sin(a); float c = cos(a);
    return mat2(c, -s, s, c);
}

// --- HARDWARE FIX: Sine-less Hash ---
float hash(vec2 p) {
    vec3 p3  = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
}

// --- UPGRADED NOISE ---
float noise(vec2 p) {
    vec2 i = floor(p); 
    vec2 f = fract(p);
    f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); 
    
    return mix(mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), f.x),
               mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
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

    // --- STATIC HARDCODED VIEW CONTROLS ---
    float zoom  = 12.0;   
    float pitch = 0.05;    
    float yaw   = 0.8;    
    float roll  = -0.0;    
    float pan   = -0.06;   

    uv.x += pan;
	
	// Main Scene
    // vec3 ro = vec3(zoom * cos(pitch) * sin(yaw), zoom * sin(pitch), zoom * cos(pitch) * cos(yaw));
    
    // Exit Scene
    /* float dynamicPitch = pitch + sin(iTime * 0.2) * 0.5;
	vec3 ro = vec3(zoom * cos(dynamicPitch) * sin(yaw), zoom * sin(dynamicPitch), zoom * cos(dynamicPitch) * cos(yaw)); */
	
	/* float dynamicPitch = pitch + sin(iTime * 0.2) * 0.5;
	vec3 ro = vec3(zoom * cos(dynamicPitch) * sin(yaw), zoom * sin(dynamicPitch), zoom * cos(dynamicPitch) * cos(yaw));
    vec3 ta = vec3(0.0);
    vec3 ww = normalize(ta - ro);
    
    vec3 upVec = vec3(0.0, 1.0, 0.0);
    upVec.xy *= rot(roll);
    
    vec3 uu = normalize(cross(ww, upVec));
    vec3 vv = cross(uu, ww);
    
    vec3 rd = normalize(uv.x * uu + uv.y * vv + 1.2 * ww); */
    
    // --- GLITCH-FREE POLE-TO-POLE ---
	float speed = 0.5; 
	float time = iTime * speed;
	float staticZoom = 15.0; 
	
	// 1. THE FIX: Clamp the pitch slightly so it never hits the EXACT vertical pole
	// 1.57 is 90 degrees. 1.565 stays 0.5 degrees away, preventing the "spin" glitch.
	float dynamicPitch = sin(time * 0.5) * 1.565;
	
	vec3 ro = vec3(
	    staticZoom * cos(dynamicPitch) * sin(time), 
	    staticZoom * sin(dynamicPitch), 
	    staticZoom * cos(dynamicPitch) * cos(time)
	);
	
	// 2. THE MATRIX FIX: Use a more stable "Right" vector
	vec3 target = vec3(0.0);
	vec3 forward = normalize(target - ro);
	
	// We nudge the Up vector so it is never parallel to the camera path
	vec3 safeUp = normalize(vec3(0.001, 1.0, 0.001)); 
	vec3 right = normalize(cross(safeUp, forward));
	vec3 up = cross(forward, right);
	
	vec3 rd = normalize(forward * 1.5 + uv.x * right + uv.y * up);
    
    vec3 p = ro; vec3 v = rd;
    float h2 = dot(cross(p, v), cross(p, v));
    
    vec3 accumCol = vec3(0.0);
    float accumAlpha = 0.0;
    float atmosphericGlow = 0.0; 
    
    float min_r = 1000.0; 
    
    for(int i = 0; i < MAX_STEPS; i++) {
        float r2 = dot(p, p);
        if (r2 < EVENT_HORIZON * EVENT_HORIZON) {
            min_r = EVENT_HORIZON;
            break; 
        }
        if (r2 > 600.0) break; 
        
        float r = sqrt(r2);
        min_r = min(min_r, r); 
        
        float dt = 0.03 * r; 
        vec3 p_next = p + v * dt;
        vec3 accel = -1.5 * EVENT_HORIZON * h2 / (r2 * r2 * r) * p;
        vec3 v_next = v + accel * dt;
        
        if (r > 2.6 && r < 8.0) {
            float distToEquator = abs(p.y);
            atmosphericGlow += exp(-distToEquator * 3.0) * (0.015 / r);
        }

        if (p.y * p_next.y <= 0.0) { 
            float t = abs(p.y) / (abs(p.y) + abs(p_next.y) + 0.00001);
            vec3 hit_p = mix(p, p_next, t);
            float hit_r = length(hit_p);
            
            if (hit_r > 2.6 && hit_r < 8.0) { 
                float orbitSpeed = sqrt(EVENT_HORIZON / (2.0 * hit_r - EVENT_HORIZON));
                vec3 orbitVel = normalize(vec3(-hit_p.z, 0.0, hit_p.x)) * orbitSpeed;
                
                // Capped the maximum Doppler slightly to prevent absolute whiteouts
                float doppler = 1.0 + dot(v, orbitVel) * 2.2;
                doppler = clamp(doppler, 0.1, 4.0);
                float beaming = pow(doppler, 4.0); 
                
                vec2 diskUV = hit_p.xz;
                float angleOffset = -iTime * orbitSpeed; 
                mat2 diskRot = rot(angleOffset);
                
                float noiseVal = fbm(diskUV * diskRot * 1.5);
                float dust = smoothstep(0.0, 1.0, noiseVal); 
                
                float falloff = smoothstep(2.6, 3.2, hit_r) * smoothstep(8.0, 5.0, hit_r);
                
                // Deepened base colors: Less pure white, more rich orange/gold
                vec3 tempCol = mix(vec3(0.9, 0.25, 0.05), vec3(1.0, 0.6, 0.2), smoothstep(8.0, 4.0, hit_r)); 
                tempCol = mix(tempCol, vec3(1.0, 0.8, 0.4), smoothstep(4.0, 2.6, hit_r)); 
                
                float alpha = falloff * dust * 0.9;
                
                // Reduced emission multiplier to reveal the gas texture
                vec3 emission = tempCol * beaming * alpha * 3.5; 
                
                accumCol += emission * (1.0 - accumAlpha);
                accumAlpha += alpha * (1.0 - accumAlpha);
                if (accumAlpha > 0.99) break; 
            }
        }
        p = p_next; v = v_next;
    }
    
    // --- CLASSIC BACKGROUND STARS ---
    if (dot(p, p) > 600.0 && accumAlpha < 0.99) {
        vec3 bgDir = normalize(v);
        float stars = pow(fract(sin(dot(bgDir, vec3(12.9898, 78.233, 45.164))) * 43758.5453), 200.0);
        accumCol += vec3(stars) * (1.0 - accumAlpha);
    }
    
    float globalDoppler = 1.0 + v.x * 0.5;
    accumCol += vec3(1.0, 0.6, 0.2) * atmosphericGlow * globalDoppler * 3.5 * (1.0 - accumAlpha);

    // --- BLOOM EFFECT ---
    // Slightly softened so it doesn't crush the new texture details
    if (min_r > EVENT_HORIZON && accumAlpha < 0.99) {
        float photonRingGlow = pow(EVENT_HORIZON / min_r, 5.0);
        accumCol += vec3(1.0, 0.5, 0.1) * photonRingGlow * 1.2 * globalDoppler * (1.0 - accumAlpha);
    }

    accumCol = accumCol * 0.6;
    accumCol = (accumCol * (2.51 * accumCol + 0.03)) / (accumCol * (2.43 * accumCol + 0.59) + 0.14);
    
    fragColor = vec4(accumCol, 1.0);
}