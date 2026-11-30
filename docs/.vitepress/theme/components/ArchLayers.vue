<script setup lang="ts">
import { useData } from 'vitepress'

const { isDark, lang } = useData()

const zh = [
  { key: 'control', title: '控制面', tags: '信令 · 调度 · 计费 · 策略' },
  { key: 'signal', title: '信令', tags: 'NATS JetStream 总线' },
  { key: 'media', title: '媒体', tags: 'WebRTC / SRTP · 媒体转发' },
  { key: 'data', title: '数据', tags: '对象存储 · 索引 · 元数据' },
]

const en = [
  { key: 'control', title: 'Control', tags: 'Signaling · Dispatch · Billing · Policy' },
  { key: 'signal', title: 'Signaling', tags: 'NATS JetStream bus' },
  { key: 'media', title: 'Media', tags: 'WebRTC / SRTP · media relay' },
  { key: 'data', title: 'Data', tags: 'Object store · Index · Metadata' },
]

const layers = () => (lang.value.startsWith('zh') ? zh : en)
</script>

<template>
  <div class="arch-canvas" :class="{ dark: isDark }" aria-hidden="true">
    <div class="arch-canvas__blueprint" />
    <div class="arch-canvas__stack">
      <div
        v-for="layer in layers()"
        :key="layer.key"
        class="arch-layer"
        :data-layer="layer.key"
      >
        <span class="arch-layer__icon">
          <svg v-if="layer.key === 'control'" viewBox="0 0 24 24" fill="none">
            <rect x="3" y="3" width="7" height="7" rx="1.5" stroke="currentColor" stroke-width="1.6" />
            <rect x="14" y="3" width="7" height="7" rx="1.5" stroke="currentColor" stroke-width="1.6" />
            <rect x="3" y="14" width="7" height="7" rx="1.5" stroke="currentColor" stroke-width="1.6" />
            <rect x="14" y="14" width="7" height="7" rx="1.5" stroke="currentColor" stroke-width="1.6" />
          </svg>
          <svg v-else-if="layer.key === 'signal'" viewBox="0 0 24 24" fill="none">
            <circle cx="6" cy="12" r="2.2" stroke="currentColor" stroke-width="1.6" />
            <circle cx="18" cy="6" r="2.2" stroke="currentColor" stroke-width="1.6" />
            <circle cx="18" cy="18" r="2.2" stroke="currentColor" stroke-width="1.6" />
            <path d="M8 11.2 15.8 7.2M8 12.8l7.8 4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
          </svg>
          <svg v-else-if="layer.key === 'media'" viewBox="0 0 24 24" fill="none">
            <path d="M8 6.5v11l10-5.5-10-5.5Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" />
          </svg>
          <svg v-else viewBox="0 0 24 24" fill="none">
            <ellipse cx="12" cy="7" rx="7" ry="3" stroke="currentColor" stroke-width="1.6" />
            <path d="M5 7v10c0 1.7 3.1 3 7 3s7-1.3 7-3V7" stroke="currentColor" stroke-width="1.6" />
            <path d="M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3" stroke="currentColor" stroke-width="1.6" />
          </svg>
        </span>
        <div class="arch-layer__copy">
          <strong>{{ layer.title }}</strong>
          <span>{{ layer.tags }}</span>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.arch-canvas {
  position: relative;
  width: min(100%, 520px);
  margin: 0 auto;
  aspect-ratio: 5 / 4.6;
  display: flex;
  align-items: center;
  justify-content: center;
}

.arch-canvas__blueprint {
  position: absolute;
  inset: 4% 0 0;
  border-radius: 28px;
  background:
    linear-gradient(135deg, rgba(255, 255, 255, 0.55), rgba(238, 242, 240, 0.2)),
    repeating-linear-gradient(
      90deg,
      transparent,
      transparent 27px,
      rgba(28, 43, 36, 0.035) 27px,
      rgba(28, 43, 36, 0.035) 28px
    ),
    repeating-linear-gradient(
      0deg,
      transparent,
      transparent 27px,
      rgba(28, 43, 36, 0.035) 27px,
      rgba(28, 43, 36, 0.035) 28px
    );
  border: 1px solid rgba(28, 43, 36, 0.08);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.7);
  transform: perspective(900px) rotateY(-8deg) rotateX(4deg);
  transform-origin: center;
}

.arch-canvas.dark .arch-canvas__blueprint {
  background:
    linear-gradient(135deg, rgba(36, 48, 42, 0.7), rgba(20, 28, 24, 0.4)),
    repeating-linear-gradient(
      90deg,
      transparent,
      transparent 27px,
      rgba(255, 255, 255, 0.04) 27px,
      rgba(255, 255, 255, 0.04) 28px
    ),
    repeating-linear-gradient(
      0deg,
      transparent,
      transparent 27px,
      rgba(255, 255, 255, 0.04) 27px,
      rgba(255, 255, 255, 0.04) 28px
    );
  border-color: rgba(255, 255, 255, 0.08);
  box-shadow: none;
}

.arch-canvas__stack {
  position: relative;
  z-index: 1;
  width: 86%;
  display: flex;
  flex-direction: column;
  gap: 12px;
  transform: translateY(4px);
}

.arch-layer {
  display: flex;
  align-items: center;
  gap: 14px;
  min-height: 72px;
  padding: 14px 18px;
  border-radius: 16px;
  border: 1px solid rgba(28, 43, 36, 0.08);
  backdrop-filter: blur(10px);
  box-shadow: 0 10px 28px rgba(28, 43, 36, 0.05);
  transition: transform 0.25s ease, box-shadow 0.25s ease;
}

.arch-layer:hover {
  transform: translateX(-4px);
  box-shadow: 0 14px 32px rgba(28, 43, 36, 0.08);
}

.arch-layer[data-layer='control'] {
  background: rgba(255, 255, 255, 0.78);
}
.arch-layer[data-layer='signal'] {
  background: rgba(214, 228, 240, 0.72);
}
.arch-layer[data-layer='media'] {
  background: rgba(214, 232, 224, 0.78);
}
.arch-layer[data-layer='data'] {
  background: rgba(236, 232, 226, 0.82);
}

.arch-canvas.dark .arch-layer {
  border-color: rgba(255, 255, 255, 0.08);
  box-shadow: none;
}
.arch-canvas.dark .arch-layer[data-layer='control'] {
  background: rgba(48, 58, 54, 0.85);
}
.arch-canvas.dark .arch-layer[data-layer='signal'] {
  background: rgba(48, 68, 84, 0.75);
}
.arch-canvas.dark .arch-layer[data-layer='media'] {
  background: rgba(40, 72, 58, 0.75);
}
.arch-canvas.dark .arch-layer[data-layer='data'] {
  background: rgba(68, 60, 52, 0.72);
}

.arch-layer__icon {
  flex: 0 0 36px;
  width: 36px;
  height: 36px;
  display: grid;
  place-items: center;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.55);
  color: var(--gvos-ink, #1c2b24);
}

.arch-canvas.dark .arch-layer__icon {
  background: rgba(255, 255, 255, 0.08);
  color: #e8eee9;
}

.arch-layer__icon svg {
  width: 20px;
  height: 20px;
}

.arch-layer__copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.arch-layer__copy strong {
  font-size: 15px;
  font-weight: 650;
  letter-spacing: 0.01em;
  color: var(--gvos-ink, #1c2b24);
}

.arch-layer__copy span {
  font-size: 12.5px;
  color: var(--gvos-muted, #6b7a72);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.arch-canvas.dark .arch-layer__copy strong {
  color: #eef3f0;
}
.arch-canvas.dark .arch-layer__copy span {
  color: #a7b4ac;
}

@media (max-width: 960px) {
  .arch-canvas {
    width: min(100%, 420px);
    margin-top: 8px;
  }
  .arch-canvas__blueprint {
    transform: none;
  }
}
</style>
