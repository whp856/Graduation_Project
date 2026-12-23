<script setup lang="ts">
// 声波装饰条高度（左高右低的双峰波形，对应设计稿）
const waveBars = [
  6, 10, 16, 12, 22, 34, 20, 42, 56, 36, 66, 48, 78, 58, 90, 68, 98, 76, 104, 82, 96, 72, 86, 62,
  74, 52, 62, 42, 52, 34, 42, 26, 18, 24, 16, 22, 32, 44, 34, 54, 42, 64, 48, 74, 56, 84, 62, 92,
  68, 96, 74, 88, 66, 78, 56, 68, 46, 56, 36, 44, 28, 34, 20, 24, 14, 18, 10, 8,
]
</script>

<template>
  <main class="auth-layout">
    <aside class="auth-brand">
      <p class="auth-brand__name">聆课<span>ClassNote</span></p>

      <div class="auth-brand__intro">
        <h1>
          <span class="auth-brand__line-one">听见课堂，</span>
          <span class="auth-brand__line-two">找到每句话的依据。</span>
        </h1>
        <div class="auth-brand__wave" aria-hidden="true">
          <span
            v-for="(height, index) in waveBars"
            :key="index"
            :style="{ height: `${height}px` }"
          />
        </div>
      </div>

      <p class="auth-brand__features">
        <span>录音转写</span><i>/</i><span>笔记校订</span><i>/</i><span>证据回听</span>
      </p>
      <p class="auth-brand__note">仅上传已取得授权的课堂资料</p>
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
  grid-template-columns: minmax(0, 5fr) minmax(0, 7fr);
  min-height: 100vh;
  background: var(--cn-color-page-bg);
}

.auth-brand {
  display: flex;
  flex-direction: column;
  padding: 64px 68px 68px;
  background: var(--cn-color-brand-navy);
  color: #ffffff;
}

.auth-brand__name {
  font-size: 26px;
  font-weight: 700;
  line-height: 1.3;
  letter-spacing: 0.5px;
}

.auth-brand__name span {
  margin-left: 14px;
}

.auth-brand__intro {
  margin-top: 118px;
}

.auth-brand__intro h1 {
  font-weight: 700;
  letter-spacing: 1px;
}

.auth-brand__line-one {
  display: block;
  font-size: var(--cn-font-size-display);
  line-height: 1.12;
}

.auth-brand__line-two {
  display: block;
  margin-top: 18px;
  font-size: 36px;
  line-height: 1.15;
}

.auth-brand__wave {
  display: flex;
  align-items: center;
  gap: 2px;
  height: 120px;
  margin-top: 62px;
}

.auth-brand__wave span {
  flex: 0 0 4px;
  border-radius: 2px;
  background: var(--cn-color-wave);
}

.auth-brand__features {
  display: flex;
  align-items: center;
  gap: 22px;
  margin-top: auto;
  color: var(--cn-color-brand-light);
  font-size: 18px;
  letter-spacing: 1px;
}

.auth-brand__features i {
  font-style: normal;
  opacity: 0.85;
}

.auth-brand__note {
  margin-top: 120px;
  color: var(--cn-color-brand-light);
  font-size: var(--cn-font-size-base);
  opacity: 0.92;
}

.auth-panel {
  display: flex;
  justify-content: center;
  padding: 68px 40px 48px;
  background: var(--cn-color-page-bg);
}

.auth-panel__inner {
  width: 470px;
  max-width: 100%;
}

@media (max-width: 960px) {
  .auth-layout {
    grid-template-columns: 1fr;
  }

  .auth-brand {
    padding: 26px 32px;
  }

  .auth-brand__intro {
    margin-top: 16px;
  }

  .auth-brand__line-one {
    font-size: 28px;
  }

  .auth-brand__line-two {
    margin-top: 6px;
    font-size: 24px;
  }

  .auth-brand__wave,
  .auth-brand__features {
    display: none;
  }

  .auth-brand__note {
    margin-top: 14px;
    font-size: var(--cn-font-size-sm);
  }

  .auth-panel {
    padding: 36px 24px 48px;
  }
}

@media (max-width: 560px) {
  .auth-brand {
    padding: 22px 20px;
  }

  .auth-panel {
    padding: 28px 20px 40px;
  }

  .auth-panel__inner {
    width: 100%;
  }
}
</style>
