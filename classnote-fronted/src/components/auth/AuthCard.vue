<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'

interface NetworkNode {
  x: number
  y: number
  vx: number
  vy: number
  r: number
}

const brandPanelRef = ref<HTMLElement>()
const networkCanvasRef = ref<HTMLCanvasElement>()
const waveCanvasRef = ref<HTMLCanvasElement>()

const NODE_COUNT = 28
const LINK_DISTANCE = 130
const WAVE_LINE_COUNT = 16
const WAVE_SPEED = 0.025
const NODE_COLOR = 'rgba(56, 189, 248, 0.75)'
const LINK_COLOR_PREFIX = 'rgba(56, 189, 248, '

let frameId = 0
let phase = 0
let width = 0
let height = 0
let nodes: NetworkNode[] = []
let waveContext: CanvasRenderingContext2D | null = null
let networkContext: CanvasRenderingContext2D | null = null
let resizeObserver: ResizeObserver | undefined

function initNodes(): void {
  nodes = Array.from({ length: NODE_COUNT }, () => ({
    x: width * (0.32 + Math.random() * 0.68),
    y: height * (0.02 + Math.random() * 0.48),
    vx: (Math.random() - 0.5) * 0.25,
    vy: (Math.random() - 0.5) * 0.25,
    r: Math.random() * 1.8 + 1,
  }))
}

function resizeCanvases(): void {
  const panel = brandPanelRef.value
  const networkCanvas = networkCanvasRef.value
  const waveCanvas = waveCanvasRef.value
  if (!panel || !networkCanvas || !waveCanvas) return
  width = panel.clientWidth
  height = panel.clientHeight
  const dpr = window.devicePixelRatio || 1
  networkCanvas.width = width * dpr
  networkCanvas.height = height * dpr
  waveCanvas.width = width * dpr
  waveCanvas.height = height * dpr
  networkContext = networkCanvas.getContext('2d')
  waveContext = waveCanvas.getContext('2d')
  networkContext?.setTransform(dpr, 0, 0, dpr, 0, 0)
  waveContext?.setTransform(dpr, 0, 0, dpr, 0, 0)
  initNodes()
}

function drawNodeLinks(node: NetworkNode, startIndex: number): void {
  if (!networkContext) return
  for (let j = startIndex + 1; j < nodes.length; j += 1) {
    const other = nodes[j]
    if (!other) continue
    const distance = Math.hypot(node.x - other.x, node.y - other.y)
    if (distance >= LINK_DISTANCE) continue
    networkContext.beginPath()
    networkContext.moveTo(node.x, node.y)
    networkContext.lineTo(other.x, other.y)
    networkContext.strokeStyle = `${LINK_COLOR_PREFIX}${((1 - distance / LINK_DISTANCE) * 0.28).toFixed(2)})`
    networkContext.lineWidth = 0.8
    networkContext.stroke()
  }
}

function drawNetwork(): void {
  if (!networkContext) return
  networkContext.clearRect(0, 0, width, height)
  for (let i = 0; i < nodes.length; i += 1) {
    const node = nodes[i]
    if (!node) continue
    node.x += node.vx
    node.y += node.vy
    if (node.x < width * 0.28 || node.x > width) node.vx *= -1
    if (node.y < 0 || node.y > height * 0.52) node.vy *= -1
    networkContext.beginPath()
    networkContext.arc(node.x, node.y, node.r, 0, Math.PI * 2)
    networkContext.fillStyle = NODE_COLOR
    networkContext.fill()
    drawNodeLinks(node, i)
  }
}

function drawWaveLine(lineIndex: number, centerY: number): void {
  if (!waveContext) return
  const progress = lineIndex / (WAVE_LINE_COUNT - 1)
  const offsetPhase = progress * Math.PI * 0.85
  const alpha = 0.14 + Math.sin(progress * Math.PI) * 0.45
  const gradient = waveContext.createLinearGradient(0, centerY, width, centerY)
  gradient.addColorStop(0, 'rgba(37, 99, 235, 0)')
  gradient.addColorStop(0.25, `rgba(56, 189, 248, ${alpha.toFixed(2)})`)
  gradient.addColorStop(0.55, `rgba(34, 211, 238, ${(alpha * 1.2).toFixed(2)})`)
  gradient.addColorStop(0.85, `rgba(59, 130, 246, ${(alpha * 0.8).toFixed(2)})`)
  gradient.addColorStop(1, 'rgba(37, 99, 235, 0)')
  waveContext.beginPath()
  waveContext.strokeStyle = gradient
  waveContext.lineWidth = lineIndex === 7 ? 2 : 1.1
  for (let x = 0; x <= width; x += 4) {
    const normX = x / width
    const envelope = Math.pow(Math.sin(normX * Math.PI), 1.6)
    const wave1 = Math.sin(normX * 9 - phase + offsetPhase) * 44
    const wave2 = Math.cos(normX * 15 + phase * 0.7 - offsetPhase) * 18
    const y = centerY + (wave1 + wave2) * envelope
    if (x === 0) waveContext.moveTo(x, y)
    else waveContext.lineTo(x, y)
  }
  waveContext.stroke()
}

function drawWaves(): void {
  if (!waveContext) return
  waveContext.clearRect(0, 0, width, height)
  waveContext.save()
  waveContext.globalCompositeOperation = 'screen'
  const centerY = height * 0.63
  for (let line = 0; line < WAVE_LINE_COUNT; line += 1) {
    drawWaveLine(line, centerY)
  }
  waveContext.restore()
  phase += WAVE_SPEED
}

function animate(): void {
  drawNetwork()
  drawWaves()
  frameId = window.requestAnimationFrame(animate)
}

function startCanvases(): void {
  resizeCanvases()
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    drawNetwork()
    drawWaves()
    return
  }
  if (brandPanelRef.value && 'ResizeObserver' in window) {
    resizeObserver = new ResizeObserver(resizeCanvases)
    resizeObserver.observe(brandPanelRef.value)
  } else {
    window.addEventListener('resize', resizeCanvases)
  }
  animate()
}

function stopCanvases(): void {
  window.cancelAnimationFrame(frameId)
  resizeObserver?.disconnect()
  window.removeEventListener('resize', resizeCanvases)
}

onMounted(startCanvases)
onBeforeUnmount(stopCanvases)
</script>

<template>
  <main class="auth-layout">
    <aside ref="brandPanelRef" class="auth-brand">
      <div class="auth-brand__grid" aria-hidden="true" />
      <div class="auth-brand__glow" aria-hidden="true" />
      <canvas
        ref="networkCanvasRef"
        class="auth-brand__canvas auth-brand__canvas--network"
        aria-hidden="true"
      />
      <canvas
        ref="waveCanvasRef"
        class="auth-brand__canvas auth-brand__canvas--wave"
        aria-hidden="true"
      />

      <div class="auth-brand__header">
        <span class="auth-brand__logo" aria-hidden="true">
          <span v-for="index in 6" :key="index" />
        </span>
        <p class="auth-brand__name">聆课<span>ClassNote</span></p>
      </div>

      <div class="auth-brand__hero">
        <h1 class="auth-brand__title">听见课堂，<br />找到每句话的依据。</h1>
      </div>

      <p class="auth-brand__features">
        <span class="auth-brand__feature">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 2v20M8 6v12M16 6v12M4 10v4M20 10v4" />
          </svg>
          录音转写
        </span>
        <i class="auth-brand__divider">/</i>
        <span class="auth-brand__feature">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
          </svg>
          笔记校订
        </span>
        <i class="auth-brand__divider">/</i>
        <span class="auth-brand__feature">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="9" />
            <polygon class="auth-brand__icon-fill" points="10 8 16 12 10 16 10 8" />
          </svg>
          证据回听
        </span>
      </p>
    </aside>

    <section class="auth-panel">
      <div class="auth-panel__inner">
        <slot />
      </div>
    </section>
  </main>
</template>

<style scoped>
.auth-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  height: 100vh;
  background: var(--cn-color-page-bg);
}

.auth-brand {
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  padding: 48px 56px;
  overflow: hidden;
  background: radial-gradient(
    circle at 20% 25%,
    var(--cn-color-brand-bg-1) 0%,
    var(--cn-color-brand-bg-2) 60%,
    var(--cn-color-brand-bg-3) 100%
  );
  color: var(--cn-color-text-inverse);
  user-select: none;
}

.auth-brand__grid {
  position: absolute;
  inset: 0;
  z-index: 1;
  background-image:
    linear-gradient(var(--cn-color-brand-grid) 1px, transparent 1px),
    linear-gradient(90deg, var(--cn-color-brand-grid) 1px, transparent 1px);
  background-size: 44px 44px;
  mask-image: radial-gradient(ellipse at 50% 55%, var(--cn-color-brand-mask) 25%, transparent 80%);
  -webkit-mask-image: radial-gradient(
    ellipse at 50% 55%,
    var(--cn-color-brand-mask) 25%,
    transparent 80%
  );
  pointer-events: none;
}

.auth-brand__glow {
  position: absolute;
  top: 52%;
  left: 48%;
  z-index: 1;
  width: 520px;
  height: 520px;
  border-radius: 50%;
  background: radial-gradient(
    circle,
    var(--cn-color-brand-glow) 0%,
    var(--cn-color-brand-glow-soft) 45%,
    transparent 70%
  );
  filter: blur(32px);
  transform: translate(-50%, -50%);
  pointer-events: none;
}

.auth-brand__canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
}

.auth-brand__canvas--network {
  z-index: 1;
  opacity: 0.6;
}

.auth-brand__canvas--wave {
  z-index: 2;
}

.auth-brand__header {
  position: relative;
  z-index: 3;
  display: flex;
  align-items: center;
  gap: 12px;
}

.auth-brand__logo {
  display: flex;
  align-items: center;
  gap: 3px;
  height: 22px;
}

.auth-brand__logo span {
  display: block;
  width: 3px;
  border-radius: 2px;
  background: linear-gradient(180deg, var(--cn-color-brand-cyan), var(--cn-color-brand-blue));
  box-shadow: 0 0 8px var(--cn-color-brand-shadow);
  animation: logo-pulse 1.6s ease-in-out infinite;
}

.auth-brand__logo span:nth-child(1) {
  height: 8px;
  animation-delay: 0s;
}

.auth-brand__logo span:nth-child(2) {
  height: 15px;
  animation-delay: 0.2s;
}

.auth-brand__logo span:nth-child(3) {
  height: 22px;
  animation-delay: 0.4s;
}

.auth-brand__logo span:nth-child(4) {
  height: 13px;
  animation-delay: 0.6s;
}

.auth-brand__logo span:nth-child(5) {
  height: 18px;
  animation-delay: 0.3s;
}

.auth-brand__logo span:nth-child(6) {
  height: 9px;
  animation-delay: 0.5s;
}

@keyframes logo-pulse {
  0%,
  100% {
    opacity: 0.8;
    transform: scaleY(0.75);
  }

  50% {
    opacity: 1;
    transform: scaleY(1.1);
  }
}

.auth-brand__name {
  color: var(--cn-color-text-inverse);
  font-size: 20px;
  font-weight: 600;
  letter-spacing: 0.5px;
}

.auth-brand__name span {
  margin-left: 6px;
  color: var(--cn-color-brand-subtle);
  font-weight: 400;
}

.auth-brand__hero {
  position: relative;
  z-index: 3;
  margin-top: -90px;
}

.auth-brand__title {
  background: linear-gradient(180deg, var(--cn-color-surface) 30%, var(--cn-color-brand-sky) 100%);
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
  color: transparent;
  font-size: 38px;
  font-weight: 600;
  line-height: 1.45;
  letter-spacing: 1.5px;
  text-shadow: 0 4px 24px var(--cn-color-brand-title-shadow);
}

.auth-brand__features {
  position: relative;
  z-index: 3;
  display: flex;
  align-items: center;
  gap: 18px;
  color: var(--cn-color-brand-muted);
  font-size: var(--cn-font-size-sm);
}

.auth-brand__feature {
  display: flex;
  align-items: center;
  gap: 6px;
  transition: color 0.3s;
}

.auth-brand__feature:hover {
  color: var(--cn-color-brand-cyan);
}

.auth-brand__feature svg {
  width: 15px;
  height: 15px;
  fill: none;
  stroke: var(--cn-color-brand-cyan);
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.auth-brand__icon-fill {
  fill: var(--cn-color-brand-cyan);
  stroke: none;
}

.auth-brand__divider {
  color: var(--cn-color-brand-divider);
  font-style: normal;
}

.auth-panel {
  display: flex;
  min-height: 0;
  padding: 32px 40px;
  overflow-y: auto;
  background: var(--cn-color-page-bg);
}

.auth-panel__inner {
  width: 100%;
  max-width: 400px;
  margin: auto;
}

@media (max-width: 900px) {
  .auth-layout {
    grid-template-columns: 1fr;
  }

  .auth-brand {
    display: none;
  }

  .auth-panel {
    padding: 32px 24px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .auth-brand__logo span {
    animation: none;
  }
}

@media (max-width: 560px) {
  .auth-panel {
    padding: 24px 16px;
  }
}
</style>
