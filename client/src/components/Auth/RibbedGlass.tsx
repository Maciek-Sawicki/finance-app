import { useEffect, useRef } from "react";

const PERIOD = 14; // seconds until the motion repeats
const FRAME = 1000 / 30; // it moves slowly, more frames would only cost battery

// The brand gradient of index.css behind a pane of vertical glass ribs. Distances
// are in heights of the panel, or in widths where it is a low band on top.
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

const float RIB = .062;

void main() {
  float unit = max(size.y, .9 * size.x);
  vec2 p = (vec2(gl_FragCoord.x, size.y - gl_FragCoord.y) - .5 * size) / unit;
  float rib = floor(p.x / RIB) + .5;
  float x = p.x / RIB - rib; // -.5..0.5 across a rib
  // Each rib is a lens: it squeezes a stretch wider than itself into its width.
  vec3 c = gradient(vec2((rib + x * 4.2) * RIB, p.y));
  c *= 1. - .42 * smoothstep(0., .5, x);
  c += (c * .5 + .006) * smoothstep(-.1, -.5, x);

  // Noise below one colour step hides banding.
  float noise = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5;
  color = vec4(toSrgb(clamp(c, 0., 1.)) + noise / 255., 1.);
}`;

const VERTEX = `#version 300 es
void main() { gl_Position = vec4(vec2(gl_VertexID % 2, gl_VertexID / 2) * 4. - 1., 0, 1); }`;

/** Decoration for the sign-in pages. Without WebGL the gradient behind it shows. */
export function RibbedGlass({ className }: { className?: string }) {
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
      console.error("Ribbed glass shader:", gl.getProgramInfoLog(program));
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
      if (still.matches || now - last < FRAME - 2) return;
      last = now;
      draw(now);
    };
    const observer = new ResizeObserver(() => {
      const scale = Math.min(devicePixelRatio, 1.5);
      canvas.width = Math.round(canvas.clientWidth * scale);
      canvas.height = Math.round(canvas.clientHeight * scale);
      draw(performance.now()); // resizing clears it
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
