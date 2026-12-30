import { useEffect, useRef } from "react";

const PERIOD = 14; // seconds until the motion repeats
const FRAME = 1000 / 30; // it moves slowly, more frames would only cost battery

// The brand gradient of index.css, seen through a card and a coin of glass that
// flow into each other. Distances are in heights of the panel.
const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 size;
uniform float time; // 0..1 over one period
out vec4 color;

// #07080f, #1f4bff, #fff0dc, #ff8f2b, #ff5c7a in OKLab
const vec3 C[5] = vec3[5](vec3(0.1370, 0.0019, -0.0157), vec3(0.5217, -0.0209, -0.2657), vec3(0.9617, 0.0079, 0.0299), vec3(0.7567, 0.0944, 0.1415), vec3(0.6968, 0.1928, 0.0443));
const float TAU = 6.28318531;

vec3 toLinear(vec3 c) {
  vec3 lms = vec3(
    c.x + .3963377774 * c.y + .2158037573 * c.z,
    c.x - .1055613458 * c.y - .0638541728 * c.z,
    c.x - .0894841775 * c.y - 1.291485548 * c.z);
  lms = lms * lms * lms;
  return clamp(vec3(
    dot(lms, vec3(4.0767416621, -3.3077115913, .2309699292)),
    dot(lms, vec3(-1.2684380046, 2.6097574011, -.3413193965)),
    dot(lms, vec3(-.0041960863, -.7034186147, 1.707614701))), 0., 1.);
}

vec3 toSrgb(vec3 c) {
  return mix(12.92 * c, 1.055 * pow(max(c, 1e-5), vec3(1. / 2.4)) - .055, step(.0031308, c));
}

vec3 gradient(vec2 p) {
  float along = (p.x - p.y) * -.70710678;
  float t = (length(p + 1.697) - 2.4 + .07 * sin(TAU * (along / 1.9 - time))) / .62;
  vec3 c = mix(C[0], C[1], smoothstep(0., .22, t));
  c = mix(c, C[2], smoothstep(.2, .42, t));
  c = mix(c, C[3], smoothstep(.4, .62, t));
  return toLinear(mix(c, C[4], smoothstep(.6, .85, t)));
}

// Distance to the edge of the glass, negative inside.
float glass(vec2 p) {
  float sway = sin(TAU * time), a = -.21 + .04 * sway;
  vec2 q = mat2(cos(a), -sin(a), sin(a), cos(a)) * (p - vec2(-.02, .06 + .01 * sway));
  vec2 d = abs(q) - vec2(.2, .106);
  float card = length(max(d, 0.)) + min(max(d.x, d.y), 0.) - .05;
  // The coin drops off the card's corner and is drawn back in.
  vec2 at = vec2(.215, .215) + vec2(.02, .045) * (.5 - .5 * cos(TAU * time));
  float coin = length(q - at) - .085;
  float h = max(.05 - abs(card - coin), 0.) / .05;
  return min(card, coin) - h * h * .0125;
}

void main() {
  vec2 p = (vec2(gl_FragCoord.x, size.y - gl_FragCoord.y) - .5 * size) / size.y;
  float px = 1. / size.y;
  float d = glass(p);
  float shadow = 1. - smoothstep(-.02, .11, glass(p - vec2(0., .035)));
  vec3 c = gradient(p) * (1. - .45 * shadow);

  if (d < px) {
    vec2 e = vec2(.002, 0.);
    vec2 normal = normalize(vec2(glass(p + e.xy) - glass(p - e.xy), glass(p + e.yx) - glass(p - e.yx)) + 1e-6);
    // Flat in the middle, rounded over the last stretch before the edge.
    float x = clamp(1. + d / .05, 0., .995);
    float bend = .17 * tan(asin(x) - asin(x / 1.5));
    vec3 inside = vec3(
      gradient(p - normal * bend * .94).r,
      gradient(p - normal * bend).g,
      gradient(p - normal * bend * 1.06).b);
    inside = inside * 1.05 + .0022;
    float light = dot(normal, vec2(-.6, -.8));
    float rim = smoothstep(-.007, -.001, d);
    inside += rim * (.55 * pow(max(light, 0.), 2.) + .22 * pow(max(-light, 0.), 3.) + .04);
    c = mix(c, inside, smoothstep(.5 * px, -.5 * px, d));
  }

  // Noise below one colour step hides banding.
  float noise = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5;
  color = vec4(toSrgb(clamp(c, 0., 1.)) + noise / 255., 1.);
}`;

const VERTEX = `#version 300 es
void main() { gl_Position = vec4(vec2(gl_VertexID % 2, gl_VertexID / 2) * 4. - 1., 0, 1); }`;

/** Decoration for the sign-in pages. Without WebGL the gradient behind it shows. */
export function GlassCard({ className }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current!;
    const gl = canvas.getContext("webgl2", { antialias: false });
    if (!gl) return;

    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.error("Glass card shader:", gl.getProgramInfoLog(program));
      return;
    }
    gl.useProgram(program);
    const size = gl.getUniformLocation(program, "size");
    const time = gl.getUniformLocation(program, "time");

    const still = matchMedia("(prefers-reduced-motion: reduce)");
    let last = -Infinity;
    let frame = 0;
    const draw = (now: number) => {
      const seconds = still.matches ? 0 : now / 1000;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(size, canvas.width, canvas.height);
      gl.uniform1f(time, (seconds % PERIOD) / PERIOD);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    const loop = (now: number) => {
      frame = requestAnimationFrame(loop);
      // The panel is hidden on small screens and then has no size.
      if (still.matches || !canvas.clientWidth || now - last < FRAME - 2) return;
      last = now;
      draw(now);
    };
    const observer = new ResizeObserver(() => {
      const scale = Math.min(devicePixelRatio, 1.5);
      canvas.width = Math.round(canvas.clientWidth * scale);
      canvas.height = Math.round(canvas.clientHeight * scale);
      if (canvas.width) draw(performance.now()); // resizing clears it
    });
    observer.observe(canvas);
    frame = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      gl.deleteProgram(program);
    };
  }, []);

  return <canvas ref={ref} aria-hidden className={className} />;
}
