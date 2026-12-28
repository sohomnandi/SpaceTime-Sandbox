#version 330 core

out vec4 fragColor;

uniform vec2  iResolution;
uniform float iTime;

// Metric: 0 = Schwarzschild, 1 = Kerr, 2 = Morris-Thorne
uniform int   uMetric;

// Camera & Metric Parameters
uniform float uYaw;
uniform float uPitch;
uniform float uZoom;
uniform float uRoll;
uniform vec2  uPan;
uniform float uHorizon;       // r_s = 2M for BH, base throat scale for Wormhole
uniform float uSpin;          // Kerr dimensionless spin a* in [-0.99, 0.99]
uniform float uThroatLen;     // Morris-Thorne throat half-length
uniform float uWormholeL;     // Signed proper radial coord l0
uniform float uWormholeSide;  // +1.0 = Universe A, -1.0 = Universe B
uniform float uLookYaw;       // Free-look horizontal rotation (Morris-Thorne)
uniform float uLookPitch;     // Free-look vertical rotation (Morris-Thorne)

// Visual toggles
uniform int   uShowDisk;
uniform int   uBloom;

#define PI 3.14159265359
#define MAX_STEPS 260

mat2 rot(float a) {
    float s = sin(a), c = cos(a);
    return mat2(c, -s, s, c);
}

// ============================================================
// SINE-LESS HASHES & PROCEDURAL NOISE
// ============================================================
float hash21(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
}

vec3 hash33(vec3 p3) {
    p3 = fract(p3 * vec3(0.1031, 0.1030, 0.0973));
    p3 += dot(p3, p3.yxz + 33.33);
    return fract((p3.xxy + p3.yxx) * p3.zyx);
}

float valueNoise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    return mix(
        mix(hash21(i + vec2(0.0, 0.0)), hash21(i + vec2(1.0, 0.0)), f.x),
        mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
        f.y
    );
}

float valueNoise3(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float n000 = hash33(i + vec3(0.0, 0.0, 0.0)).x;
    float n100 = hash33(i + vec3(1.0, 0.0, 0.0)).x;
    float n010 = hash33(i + vec3(0.0, 1.0, 0.0)).x;
    float n110 = hash33(i + vec3(1.0, 1.0, 0.0)).x;
    float n001 = hash33(i + vec3(0.0, 0.0, 1.0)).x;
    float n101 = hash33(i + vec3(1.0, 0.0, 1.0)).x;
    float n011 = hash33(i + vec3(0.0, 1.0, 1.0)).x;
    float n111 = hash33(i + vec3(1.0, 1.0, 1.0)).x;
    float nx00 = mix(n000, n100, f.x);
    float nx10 = mix(n010, n110, f.x);
    float nx01 = mix(n001, n101, f.x);
    float nx11 = mix(n011, n111, f.x);
    return mix(mix(nx00, nx10, f.y), mix(nx01, nx11, f.y), f.z);
}

float fbm2(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    mat2 r = rot(0.5);
    for (int i = 0; i < 5; i++) {
        v += a * valueNoise2(p);
        p = p * 2.02 * r;
        a *= 0.5;
    }
    return v;
}

float fbm3(vec3 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
        v += a * valueNoise3(p);
        p = p * 2.05 + vec3(13.1, 7.7, 5.3);
        a *= 0.5;
    }
    return v;
}

// ============================================================
// PROCEDURAL SKYBOXES (3D cell stars + nebulae)
// ============================================================
vec3 starLayer(vec3 dir, float scale, float density, vec3 seedOffset) {
    vec3 p = dir * scale + seedOffset;
    vec3 id = floor(p);
    vec3 f = fract(p) - 0.5;
    vec3 rnd = hash33(id);
    if (rnd.x < density) return vec3(0.0);

    vec3 starPos = (rnd - 0.5) * 0.72;
    float d = length(f - starPos);
    float brightness = smoothstep(0.14, 0.0, d);
    brightness = pow(brightness, 2.2) * (0.45 + 1.8 * pow(rnd.y, 4.0));

    vec3 starCol = mix(vec3(0.68, 0.82, 1.0), vec3(1.0, 0.82, 0.62), rnd.z);
    return starCol * brightness;
}

vec3 sampleUniverseA(vec3 dir) {
    dir = normalize(dir);
    vec3 gDir = dir;
    gDir.yz *= rot(0.55);
    gDir.xz *= rot(0.35);

    float band = exp(-abs(gDir.y) * 4.5);
    float neb = fbm3(gDir * 3.2);
    float dust = smoothstep(0.38, 0.72, fbm3(gDir * 6.5 + vec3(4.2)));

    vec3 col = vec3(0.005, 0.008, 0.018);
    col += band * neb * vec3(0.14, 0.22, 0.42) * (1.0 - 0.65 * dust);
    col += band * pow(neb, 3.0) * vec3(0.35, 0.50, 0.75) * 0.45;

    col += starLayer(dir, 55.0, 0.82, vec3(0.0)) * 1.1;
    col += starLayer(dir, 115.0, 0.88, vec3(19.3, 4.1, 7.2)) * 0.75;
    return col;
}

vec3 sampleUniverseB(vec3 dir) {
    dir = normalize(dir);
    vec3 gDir = dir;
    gDir.xy *= rot(-0.7);
    gDir.xz *= rot(1.1);

    float band = exp(-abs(gDir.y) * 3.4);
    float neb = fbm3(gDir * 2.8 + vec3(11.4));
    float filaments = fbm3(gDir * 6.0 - vec3(3.1));

    vec3 col = vec3(0.024, 0.010, 0.016);
    col += band * neb * vec3(0.75, 0.34, 0.14) * 0.75;
    col += band * pow(filaments, 2.5) * vec3(0.95, 0.65, 0.28) * 0.6;
    col += (1.0 - band) * pow(neb, 3.0) * vec3(0.38, 0.12, 0.32) * 0.55;

    vec3 coreDir = normalize(vec3(0.35, 0.18, 0.92));
    float coreDot = max(dot(dir, coreDir), 0.0);
    col += vec3(1.0, 0.78, 0.48) * pow(coreDot, 90.0) * 1.8;
    col += vec3(0.95, 0.38, 0.22) * pow(coreDot, 16.0) * 0.45;

    col += starLayer(dir, 50.0, 0.78, vec3(41.2, 12.8, 3.5)) * 1.25;
    col += starLayer(dir, 105.0, 0.85, vec3(8.7, 29.1, 17.4)) * 0.85;
    return col;
}

// ============================================================
// FEATHERY DOMAIN-WARPED ACCRETION DISK (2*pi Seamless)
// ============================================================
void shadeDiskHit(
    float hit_r, float hit_phi, float r_in, float r_out,
    float omega, float g_shift,
    inout vec3 accumCol, inout float accumAlpha
) {
    float span = max(r_out - r_in, 0.001);
    float radialT = clamp((hit_r - r_in) / span, 0.0, 1.0);

    // Strictly 2*pi periodic in hit_phi -> zero seam at +-pi
    float flow1 = iTime * clamp(omega * 2.2, 0.07, 1.25);
    float flow2 = iTime * clamp(omega * 1.35, 0.05, 0.80);
    float logR = log(max(hit_r / max(r_in, 0.25), 0.1));

    float ang1 = hit_phi - flow1 + 2.3 * logR;
    float ang2 = hit_phi - flow2 + 1.25 * logR;

    vec2 p1 = vec2(cos(ang1), sin(ang1)) * (hit_r * 0.85);
    vec2 p2 = vec2(cos(ang2), sin(ang2)) * (hit_r * 1.35);

    // Soft domain warping for airy gaseous plasma filaments
    vec2 warp = vec2(
        fbm2(p1 * 0.75 + vec2(3.1, 1.7)),
        fbm2(p1 * 0.75 + vec2(-2.4, 5.2))
    ) - 0.5;

    float n1 = fbm2(p1 + 1.45 * warp);
    float n2 = fbm2(p2 * 1.35 - 0.95 * warp);
    float density = mix(n1, n2, 0.45);
    float wisps = smoothstep(0.20, 0.88, density);

    float innerFade = smoothstep(r_in, r_in + span * 0.09, hit_r);
    float outerFade = pow(smoothstep(r_out, r_in + span * 0.22, hit_r), 1.4);
    float falloff = innerFade * outerFade;

    // Temperature gradient (incandescent cream-gold -> amber -> smoky crimson)
    vec3 baseCol = mix(vec3(1.0, 0.92, 0.72), vec3(1.0, 0.56, 0.17), smoothstep(0.0, 0.36, radialT));
    baseCol = mix(baseCol, vec3(0.68, 0.15, 0.03), smoothstep(0.36, 1.0, radialT));

    // Relativistic Doppler + gravitational color shift
    float shiftT = clamp((g_shift - 0.85) * 1.15, -0.75, 0.85);
    if (shiftT > 0.0) {
        baseCol = mix(baseCol, vec3(0.84, 0.93, 1.0), shiftT * 0.50);
    } else {
        baseCol = mix(baseCol, vec3(0.55, 0.08, 0.015), -shiftT * 0.70);
    }

    float beaming = pow(clamp(g_shift, 0.18, 2.35), 3.4);
    float alpha = clamp(falloff * (0.14 + 0.86 * wisps) * 0.82, 0.0, 1.0);
    vec3 emission = baseCol * beaming * falloff * (0.22 + 1.45 * wisps) * 2.3;

    accumCol += emission * (1.0 - accumAlpha);
    accumAlpha += alpha * (1.0 - accumAlpha);
}

// ============================================================
// MODE 0: SCHWARZSCHILD BLACK HOLE (Exact RK4 Null Geodesics)
// ============================================================
vec3 schwAccel(vec3 p, float rs, float h2) {
    float r2 = dot(p, p);
    float r = sqrt(r2);
    return -1.5 * rs * h2 / (r2 * r2 * r + 1e-6) * p;
}

vec3 traceSchwarzschild(vec3 ro, vec3 rd) {
    float rs = uHorizon;
    float M = 0.5 * rs;
    float r_in = 3.0 * rs;    // Exact ISCO = 6M = 3 r_s
    float r_out = 9.0 * rs;
    float escape_r2 = max(750.0, (uZoom + 18.0) * (uZoom + 18.0));

    vec3 p = ro;
    vec3 v = rd;
    float h2 = dot(cross(p, v), cross(p, v));

    vec3 accumCol = vec3(0.0);
    float accumAlpha = 0.0;
    float min_r = 1000.0;
    bool hitHorizon = false;
    bool escaped = false;

    for (int i = 0; i < MAX_STEPS; i++) {
        float r2 = dot(p, p);
        if (r2 < rs * rs * 1.005) {
            hitHorizon = true;
            min_r = rs;
            break;
        }
        if (r2 > escape_r2) {
            escaped = true;
            break;
        }

        float r = sqrt(r2);
        min_r = min(min_r, r);
        float dt = clamp(0.030 * r, 0.010, 0.45);

        vec3 k1p = v;
        vec3 k1v = schwAccel(p, rs, h2);

        vec3 p2 = p + 0.5 * dt * k1p;
        vec3 v2 = v + 0.5 * dt * k1v;
        vec3 k2p = v2;
        vec3 k2v = schwAccel(p2, rs, h2);

        vec3 p3 = p + 0.5 * dt * k2p;
        vec3 v3 = v + 0.5 * dt * k2v;
        vec3 k3p = v3;
        vec3 k3v = schwAccel(p3, rs, h2);

        vec3 p4 = p + dt * k3p;
        vec3 v4 = v + dt * k3v;
        vec3 k4p = v4;
        vec3 k4v = schwAccel(p4, rs, h2);

        vec3 p_next = p + (dt / 6.0) * (k1p + 2.0 * k2p + 2.0 * k3p + k4p);
        vec3 v_next = v + (dt / 6.0) * (k1v + 2.0 * k2v + 2.0 * k3v + k4v);

        if (uShowDisk != 0 && p.y * p_next.y <= 0.0) {
            float t = abs(p.y) / (abs(p.y) + abs(p_next.y) + 1e-6);
            vec3 hit_p = mix(p, p_next, t);
            float hit_r = length(hit_p);

            if (hit_r > r_in && hit_r < r_out) {
                float hit_phi = atan(-hit_p.z, hit_p.x);
                float omega = sqrt(M / (hit_r * hit_r * hit_r));
                vec3 orbitVel = normalize(vec3(hit_p.z, 0.0, -hit_p.x)) * (omega * hit_r);
                float gravRedshift = sqrt(max(1.0 - 1.5 * rs / hit_r, 0.05));
                float doppler = clamp(1.0 + dot(normalize(v), orbitVel) * 2.0, 0.2, 2.8);
                float g_shift = gravRedshift * doppler;

                shadeDiskHit(hit_r, hit_phi, r_in, r_out, omega, g_shift, accumCol, accumAlpha);
                if (accumAlpha > 0.99) break;
            }
        }

        p = p_next;
        v = v_next;
    }

    if (escaped && accumAlpha < 0.99) {
        accumCol += sampleUniverseA(normalize(v)) * (1.0 - accumAlpha);
    }

    // Crisp photon-sphere halo ONLY for escaping rays (keeps shadow true pitch black)
    if (uBloom != 0 && !hitHorizon && escaped && accumAlpha < 0.99) {
        float photonRing = pow(clamp(1.5 * rs / max(min_r, 1.5 * rs), 0.0, 1.0), 10.0);
        accumCol += vec3(1.0, 0.58, 0.22) * photonRing * 0.55 * (1.0 - accumAlpha);
    }

    return accumCol;
}

// ============================================================
// MODE 1: KERR BLACK HOLE (Exact Cartesian Kerr-Schild RK4)
// Zero polar singularity, zero horizon singularity
// ============================================================
vec3 worldToKS(vec3 w) {
    // Right-handed map: World +Y (spin axis) -> KS +z
    return vec3(w.x, -w.z, w.y);
}

vec3 ksToWorld(vec3 k) {
    return vec3(k.x, k.z, -k.y);
}

float kerrISCO(float M, float a_star) {
    float a = clamp(a_star, -0.99, 0.99);
    float one_m_a2 = max(1.0 - a * a, 1e-6);
    float z1 = 1.0 + pow(one_m_a2, 1.0 / 3.0) * (pow(1.0 + a, 1.0 / 3.0) + pow(1.0 - a, 1.0 / 3.0));
    float z2 = sqrt(3.0 * a * a + z1 * z1);
    float sgn = (a >= 0.0) ? 1.0 : -1.0;
    return M * (3.0 + z2 - sgn * sqrt(max((3.0 - z1) * (3.0 + z1 + 2.0 * z2), 0.0)));
}

float ksRadius(vec3 x, float a2) {
    float rho2 = dot(x, x) - a2;
    float r2 = 0.5 * (rho2 + sqrt(max(rho2 * rho2 + 4.0 * a2 * x.z * x.z, 0.0)));
    return sqrt(max(r2, 1e-8));
}

void ksDerivBwd(vec3 x, vec3 p, float M, float a, float a2, float E, out vec3 dx, out vec3 dp) {
    float r = ksRadius(x, a2);
    float r2 = r * r;
    float ra = r2 + a2;
    float D = max(r2 * r2 + a2 * x.z * x.z, 1e-8);
    float H = (2.0 * M * r2 * r) / D;
    vec3 l = vec3((r * x.x + a * x.y) / ra, (r * x.y - a * x.x) / ra, x.z / r);

    float L = E + dot(l, p);

    // Backward-in-time Hamilton's equations (negated forward derivatives)
    dx = -(p - H * L * l);

    vec3 gradR = (r / D) * vec3(r2 * x.x, r2 * x.y, ra * x.z);
    vec3 gradH = (2.0 * M * r2 / (D * D)) * (
        (3.0 * a2 * x.z * x.z - r2 * r2) * gradR - vec3(0.0, 0.0, 2.0 * a2 * r * x.z)
    );

    float Ap = p.x * x.x + p.y * x.y;
    float Bp = p.x * x.y - p.y * x.x;
    float dpl_dr = (Ap * (a2 - r2) - 2.0 * r * a * Bp) / (ra * ra) - (p.z * x.z) / r2;
    vec3 pGradL = vec3((r * p.x - a * p.y) / ra, (r * p.y + a * p.x) / ra, p.z / r) + dpl_dr * gradR;

    dp = -(0.5 * L * L * gradH + H * L * pGradL);
}

vec3 traceKerr(vec3 ro, vec3 rd) {
    float M = 0.5 * uHorizon;
    float a_star = clamp(uSpin, -0.99, 0.99);
    float a = a_star * M;
    float a2 = a * a;
    float r_plus = M + sqrt(max(M * M - a2, 0.0));

    vec3 x = worldToKS(ro);
    vec3 k = worldToKS(-rd); // Forward-in-time spatial photon direction

    float r0 = ksRadius(x, a2);
    float r0_2 = r0 * r0;
    float ra0 = r0_2 + a2;
    float D0 = max(r0_2 * r0_2 + a2 * x.z * x.z, 1e-8);
    float H0 = (2.0 * M * r0_2 * r0) / D0;
    vec3 l0 = vec3((r0 * x.x + a * x.y) / ra0, (r0 * x.y - a * x.x) / ra0, x.z / r0);

    // Exact null covariant momentum p_mu = (-E, p) in Kerr-Schild
    float s0 = dot(l0, k);
    float E = sqrt(max(1.0 - H0 + H0 * s0 * s0, 1e-6));
    float k0 = (E + H0 * s0) / max(1.0 - H0, 1e-4);
    vec3 p = k + H0 * (k0 + s0) * l0;

    // Exact conserved axial angular momentum & observer energy
    float Lz = x.x * p.y - x.y * p.x;
    float E_obs = E / sqrt(max(1.0 - H0, 0.05));

    float r_in = kerrISCO(M, a_star);
    float r_out = max(r_in + 9.0 * M, 18.0 * M);
    float escape_r = max(28.0, uZoom + 18.0);

    vec3 accumCol = vec3(0.0);
    float accumAlpha = 0.0;
    float min_r = 1000.0;
    bool hitHorizon = false;
    bool escaped = false;
    vec3 lastDx = worldToKS(rd);

    for (int i = 0; i < MAX_STEPS; i++) {
        float r = ksRadius(x, a2);
        if (r <= r_plus * 1.008) {
            hitHorizon = true;
            min_r = r_plus;
            break;
        }
        if (r > escape_r) {
            escaped = true;
            break;
        }

        min_r = min(min_r, r);

        vec3 k1x, k1p;
        ksDerivBwd(x, p, M, a, a2, E, k1x, k1p);
        lastDx = k1x;

        // Adaptive step tightens smoothly near the horizon/photon shell
        float speed = max(length(k1x), 0.5);
        float dlam = clamp(0.052 * max(r - 0.55 * r_plus, 0.08 * M) / speed, 0.008 * M, 0.55);

        vec3 k2x, k2p;
        ksDerivBwd(x + 0.5 * dlam * k1x, p + 0.5 * dlam * k1p, M, a, a2, E, k2x, k2p);

        vec3 k3x, k3p;
        ksDerivBwd(x + 0.5 * dlam * k2x, p + 0.5 * dlam * k2p, M, a, a2, E, k3x, k3p);

        vec3 k4x, k4p;
        ksDerivBwd(x + dlam * k3x, p + dlam * k3p, M, a, a2, E, k4x, k4p);

        vec3 x_next = x + (dlam / 6.0) * (k1x + 2.0 * k2x + 2.0 * k3x + k4x);
        vec3 p_next = p + (dlam / 6.0) * (k1p + 2.0 * k2p + 2.0 * k3p + k4p);

        // Exact equatorial plane crossing (z_KS = 0)
        if (uShowDisk != 0 && x.z * x_next.z <= 0.0) {
            float t = abs(x.z) / (abs(x.z) + abs(x_next.z) + 1e-6);
            vec3 hit_x = mix(x, x_next, t);
            float hit_r = ksRadius(hit_x, a2);

            if (hit_r > r_in && hit_r < r_out) {
                float hit_phi = atan(hit_x.y, hit_x.x);
                float omegaK = sqrt(M) / (pow(hit_r, 1.5) + a * sqrt(M));

                float g_tt = -(1.0 - 2.0 * M / hit_r);
                float g_tphi = -2.0 * M * a / hit_r;
                float g_pp = hit_r * hit_r + a2 + 2.0 * M * a2 / hit_r;
                float ut_den = -(g_tt + 2.0 * omegaK * g_tphi + omegaK * omegaK * g_pp);
                float u_t = 1.0 / sqrt(max(ut_den, 0.01));

                // Exact GR gravitational + relativistic Doppler redshift
                float g_shift = E_obs / max(u_t * (E - omegaK * Lz), 0.10);

                shadeDiskHit(hit_r, hit_phi, r_in, r_out, omegaK, g_shift, accumCol, accumAlpha);
                if (accumAlpha > 0.99) break;
            }
        }

        x = x_next;
        p = p_next;
    }

    if (escaped && accumAlpha < 0.99) {
        vec3 bgDir = normalize(ksToWorld(lastDx));
        accumCol += sampleUniverseA(bgDir) * (1.0 - accumAlpha);
    }

    // Subtle photon-ring bloom ONLY on escaping rays (true black horizon interior)
    if (uBloom != 0 && !hitHorizon && escaped && accumAlpha < 0.99) {
        float photonRing = pow(clamp(r_plus / max(min_r, r_plus), 0.0, 1.0), 8.0);
        accumCol += vec3(1.0, 0.58, 0.22) * photonRing * 0.55 * (1.0 - accumAlpha);
    }

    return accumCol;
}

// ============================================================
// MODE 2: MORRIS-THORNE TRAVERSABLE WORMHOLE (RK4 + Exact Throat Jump)
// ============================================================
void wormholeRadius(float l, float b0, float a_w, float M_w, float invPiMw, out float r, out float dr) {
    float al = abs(l);
    if (al <= a_w) {
        r = b0;
        dr = 0.0;
    } else {
        float x = (al - a_w) * invPiMw;
        r = b0 + M_w * (x * atan(x) - 0.5 * log(1.0 + x * x));
        dr = sign(l) * (2.0 / PI) * atan(x);
    }
}

vec3 wormholeDeriv(vec3 st, float B, float B2, float b0, float a_w, float M_w, float invPiMw) {
    float r, dr;
    wormholeRadius(st.x, b0, a_w, M_w, invPiMw, r, dr);
    float invR  = 1.0 / max(r, 1e-4);
    float invR2 = invR * invR;
    return vec3(st.y, B2 * dr * invR2 * invR, B * invR2);
}

vec3 traceMorrisThorne(vec3 u_cam, vec3 rd) {
    float b0      = uHorizon * 1.25;
    float a_w     = max(uThroatLen, 0.0);
    float M_w     = max(0.45 * b0, 0.1);
    float invPiMw = 2.0 / (PI * M_w);
    float invB02  = 1.0 / (b0 * b0);

    vec3 u_sphere = uWormholeSide * u_cam;
    vec3 e_l = u_sphere;

    float dl0 = dot(rd, e_l);
    vec3 t_vec = rd - dl0 * u_sphere;
    float sin_a = length(t_vec);
    vec3 e_tan = (sin_a > 1e-6) ? (t_vec / sin_a) : vec3(0.0);

    float l0 = uWormholeL;
    float r0, dr0;
    wormholeRadius(l0, b0, a_w, M_w, invPiMw, r0, dr0);
    float B  = r0 * sin_a;
    float B2 = B * B;

    vec3 st = vec3(l0, dl0, 0.0);
    float escape_l = max(30.0, abs(l0) + 20.0 + a_w);

    vec3 accumCol = vec3(0.0);
    float accumAlpha = 0.0;
    float throatGlow = 0.0;

    float r_disk_in  = b0 * 1.35;
    float r_disk_out = b0 * 4.5;
    float eps_mouth  = max(1e-3 * b0, 1e-3);

    bool escaped = false;
    bool trapped = false;
    int stepsUsed = 0;

    for (int i = 0; i < MAX_STEPS; i++) {
        stepsUsed = i + 1;
        if (abs(st.x) > escape_l) {
            escaped = true;
            break;
        }

        // 1. Exact 1-step analytical traversal across the flat cylinder (|l| <= a_w)
        if (a_w > 0.0 && abs(st.x) <= a_w) {
            float v2 = 1.0 - B2 * invB02;
            if (v2 <= 1e-8) {
                // Turning ray (B > b0) slightly overshot the C1 mouth -> reflect cleanly outside
                if (abs(l0) > a_w && B > b0 * 1.00001) {
                    float side = (l0 >= 0.0) ? 1.0 : -1.0;
                    st.x = side * (a_w + eps_mouth);
                    st.y = side * max(abs(st.y), 1e-3);
                    continue;
                }
                if (uBloom != 0) throatGlow = 0.65;
                trapped = true;
                break;
            }

            float v_abs = sqrt(v2);
            if (v_abs < 1e-4) {
                if (uBloom != 0) throatGlow = 0.65;
                trapped = true;
                break;
            }

            float dir_l  = (st.y >= 0.0) ? 1.0 : -1.0;
            float l_exit = dir_l * (a_w + eps_mouth);
            float dt_cyl = (l_exit - st.x) / (dir_l * v_abs);

            st.x = l_exit;
            st.y = dir_l * v_abs;
            st.z = mod(st.z + B * invB02 * dt_cyl, 2.0 * PI);

            if (uBloom != 0) {
                throatGlow += clamp(dt_cyl * 0.04, 0.0, 0.65);
            }
            continue;
        }

        // 2. Reuse (r_curr, dr_curr) directly for k1 (saves 1 wormholeRadius per step)
        float r_curr, dr_curr;
        wormholeRadius(st.x, b0, a_w, M_w, invPiMw, r_curr, dr_curr);
        float invR  = 1.0 / max(r_curr, 1e-4);
        float invR2 = invR * invR;
        vec3 k1 = vec3(st.y, B2 * dr_curr * invR2 * invR, B * invR2);

        // 3. Smooth adaptive step: fine near throat/disk, fast far-field escape
        float farBoost = smoothstep(r_disk_out, r_disk_out * 2.5, r_curr);
        float dlam = clamp(0.055 * r_curr + farBoost * 0.14 * r_curr, 0.025, 2.5);

        // Gently tighten step when approaching the C1 throat mouth from outside
        float distToMouth = abs(st.x) - a_w;
        if (st.x * st.y < 0.0 && distToMouth > 0.0) {
            dlam = min(dlam, max(distToMouth / max(abs(st.y), 0.15) * 0.85, 0.025));
        }

        vec3 k2 = wormholeDeriv(st + 0.5 * dlam * k1, B, B2, b0, a_w, M_w, invPiMw);
        vec3 k3 = wormholeDeriv(st + 0.5 * dlam * k2, B, B2, b0, a_w, M_w, invPiMw);
        vec3 k4 = wormholeDeriv(st + dlam * k3,       B, B2, b0, a_w, M_w, invPiMw);

        vec3 st_next = st + (dlam / 6.0) * (k1 + 2.0 * k2 + 2.0 * k3 + k4);

        if (uBloom != 0) {
            float distThroat = abs(r_curr - b0);
            throatGlow += exp(-distThroat * 8.0) * 0.008;
        }

        // 4. Guarded disk crossing: only run trig near the disk annulus, scalar Y test first
        if (uShowDisk != 0 && st.x > 0.0 && r_curr > r_disk_in * 0.75 && r_curr < r_disk_out * 1.25) {
            float c0 = cos(st.z),      s0 = sin(st.z);
            float c1 = cos(st_next.z), s1 = sin(st_next.z);
            float yPrev = c0 * u_sphere.y + s0 * e_tan.y;
            float yNext = c1 * u_sphere.y + s1 * e_tan.y;

            if (yPrev * yNext <= 0.0) {
                float t = abs(yPrev) / (abs(yPrev) + abs(yNext) + 1e-6);
                float hit_l = mix(st.x, st_next.x, t);
                if (hit_l > 0.0) {
                    float hit_r, hit_dr;
                    wormholeRadius(hit_l, b0, a_w, M_w, invPiMw, hit_r, hit_dr);
                    if (hit_r > r_disk_in && hit_r < r_disk_out) {
                        vec3 dirPrev = c0 * u_sphere + s0 * e_tan;
                        vec3 dirNext = c1 * u_sphere + s1 * e_tan;
                        vec3 hitDir = normalize(mix(dirPrev, dirNext, t));
                        float hit_phi = atan(-hitDir.z, hitDir.x);
                        shadeDiskHit(hit_r, hit_phi, r_disk_in, r_disk_out, 0.25, 1.0, accumCol, accumAlpha);
                        if (accumAlpha > 0.99) break;
                    }
                }
            }
        }

        st = st_next;
    }

    // --- 3-line Debug Mode (uncomment to verify physical seam & step load) ---
    // float dbgUniv = escaped ? ((st.x < 0.0) ? 1.0 : 0.0) : 0.5;
    // float dbgStep = float(stepsUsed) / float(MAX_STEPS);
    // return vec3(dbgUniv, dbgStep, 0.5 + 0.5 * sin(st.z * 6.0));

    if (escaped && !trapped && accumAlpha < 0.99) {
        vec3 finalDir = normalize(cos(st.z) * u_sphere + sin(st.z) * e_tan);
        vec3 sky = (st.x >= 0.0) ? sampleUniverseA(finalDir) : sampleUniverseB(finalDir);
        accumCol += sky * (1.0 - accumAlpha);
    }

    if (uBloom != 0 && accumAlpha < 0.99) {
        accumCol += vec3(0.55, 0.78, 1.0) * min(throatGlow, 0.65) * 0.55 * (1.0 - accumAlpha);
    }

    return accumCol;
}

// ============================================================
// MAIN ENTRY
// ============================================================
void main() {
    vec2 res = max(iResolution, vec2(1.0));
    vec2 uv = (gl_FragCoord.xy - 0.5 * res.xy) / res.y;

    uv += uPan;
    uv *= rot(uRoll);

    vec3 u_cam = vec3(
        cos(uPitch) * sin(uYaw),
        sin(uPitch),
        cos(uPitch) * cos(uYaw)
    );
    vec3 ro = uZoom * u_cam;

    vec3 forward = normalize(-u_cam);
    vec3 safeUp  = vec3(0.0, 1.0, 0.0);
    vec3 right   = normalize(cross(forward, safeUp));
    vec3 up      = cross(right, forward);

    if (uMetric == 2) {
        if (abs(uLookYaw) > 1e-4) {
            float cy = cos(uLookYaw), sy = sin(uLookYaw);
            vec3 newFwd = forward * cy + right * sy;
            vec3 newRgt = right * cy - forward * sy;
            forward = newFwd;
            right = newRgt;
        }
        if (abs(uLookPitch) > 1e-4) {
            float cp = cos(uLookPitch), sp = sin(uLookPitch);
            vec3 newFwd = forward * cp + up * sp;
            vec3 newUp  = up * cp - forward * sp;
            forward = newFwd;
            up = newUp;
        }
    }

    vec3 rd = normalize(forward * 1.5 + uv.x * right + uv.y * up);

    vec3 col;
    if (uMetric == 0) {
        col = traceSchwarzschild(ro, rd);
    } else if (uMetric == 1) {
        col = traceKerr(ro, rd);
    } else {
        col = traceMorrisThorne(u_cam, rd);
    }

    // ACES Filmic Tone Mapping
    col = col * 0.65;
    col = (col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14);
    col = pow(max(col, 0.0), vec3(1.0 / 1.1));

    fragColor = vec4(col, 1.0);
}