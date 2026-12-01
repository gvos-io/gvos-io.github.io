import { defineConfig } from 'vitepress'

const CORE_REPO = 'https://github.com/gvos-io/gvos-core'
const CONSOLE_REPO = 'https://github.com/gvos-io/gvos-console'

// 侧边栏：同一节在中英目录下复用同一组相对链接
function sidebar(section: string) {
  return [
    ...(section === 'product'
      ? [
          { text: '产品体系', link: '/product/intro' },
          { text: '控制台 gvos-console', link: '/product/console' },
          { text: '实测基准', link: '/product/benchmarks' },
        ]
      : section === 'architecture'
        ? [
            { text: '架构总览', link: '/architecture/overview' },
            { text: '状态权威与多副本', link: '/architecture/state' },
            { text: '核心数据流', link: '/architecture/dataflow' },
            { text: '事件总线', link: '/architecture/event-bus' },
          ]
        : [
            {
              text: '入门',
              collapsed: false,
              items: [
                { text: '快速开始', link: '/guide/quick-start' },
                { text: '部署形态', link: '/guide/deployment' },
                { text: '生产集群架构建议', link: '/guide/cluster-architecture' },
              ],
            },
            {
              text: '生产网络与接入',
              collapsed: true,
              items: [
                { text: '生产环境网络规划', link: '/guide/network-planning' },
                { text: '开墙端口清单', link: '/guide/firewall-ports' },
                { text: '多 Trunk 与 ipallow', link: '/guide/ipallow-multi-trunk' },
                { text: 'DID 呼入口径', link: '/guide/did-inbound' },
                { text: '容量与媒体端口池', link: '/guide/capacity-media-ports' },
              ],
            },
            {
              text: 'Voice Agent 与应用层',
              collapsed: true,
              items: [
                { text: 'Voice Agent 选型', link: '/guide/voice-agents' },
                { text: 'Pipecat 集成', link: '/guide/pipecat' },
                { text: 'LiveKit 集成', link: '/guide/livekit' },
                { text: '转人工（REFER）', link: '/guide/transfer-human' },
                { text: 'FreeSWITCH 引入场景', link: '/guide/freeswitch' },
              ],
            },
            {
              text: '运营与验收',
              collapsed: true,
              items: [
                { text: '录音与合规分区', link: '/guide/recording-compliance' },
                { text: 'Teardown 强拆演练', link: '/guide/teardown-drill' },
                { text: '运营与运维', link: '/guide/operations' },
              ],
            },
            {
              text: '开发集成',
              collapsed: true,
              items: [
                { text: 'API 体系', link: '/guide/api' },
                { text: 'SDK 与 Webhook', link: '/guide/sdk' },
              ],
            },
          ]),
  ]
}

function sidebarEn(section: string) {
  return [
    ...(section === 'product'
      ? [
          { text: 'Product Family', link: '/en/product/intro' },
          { text: 'Console', link: '/en/product/console' },
          { text: 'Benchmarks', link: '/en/product/benchmarks' },
        ]
      : section === 'architecture'
        ? [
            { text: 'Overview', link: '/en/architecture/overview' },
            { text: 'State Authority & Multi-Replica', link: '/en/architecture/state' },
            { text: 'Core Data Flows', link: '/en/architecture/dataflow' },
            { text: 'Event Bus', link: '/en/architecture/event-bus' },
          ]
        : [
            {
              text: 'Getting Started',
              collapsed: false,
              items: [
                { text: 'Quick Start', link: '/en/guide/quick-start' },
                { text: 'Deployment', link: '/en/guide/deployment' },
                { text: 'Production Cluster Architecture', link: '/en/guide/cluster-architecture' },
              ],
            },
            {
              text: 'Network & Access',
              collapsed: true,
              items: [
                { text: 'Network Planning', link: '/en/guide/network-planning' },
                { text: 'Firewall Ports', link: '/en/guide/firewall-ports' },
                { text: 'Multi-Trunk & ipallow', link: '/en/guide/ipallow-multi-trunk' },
                { text: 'DID Inbound', link: '/en/guide/did-inbound' },
                { text: 'Capacity & Media Ports', link: '/en/guide/capacity-media-ports' },
              ],
            },
            {
              text: 'Voice Agents & Apps',
              collapsed: true,
              items: [
                { text: 'Voice Agent Options', link: '/en/guide/voice-agents' },
                { text: 'Pipecat Integration', link: '/en/guide/pipecat' },
                { text: 'LiveKit Integration', link: '/en/guide/livekit' },
                { text: 'Transfer to Human', link: '/en/guide/transfer-human' },
                { text: 'FreeSWITCH Scenarios', link: '/en/guide/freeswitch' },
              ],
            },
            {
              text: 'Ops & Acceptance',
              collapsed: true,
              items: [
                { text: 'Recording & Compliance', link: '/en/guide/recording-compliance' },
                { text: 'Teardown Drills', link: '/en/guide/teardown-drill' },
                { text: 'Operations', link: '/en/guide/operations' },
              ],
            },
            {
              text: 'Developer Integration',
              collapsed: true,
              items: [
                { text: 'API', link: '/en/guide/api' },
                { text: 'SDK & Webhooks', link: '/en/guide/sdk' },
              ],
            },
          ]),
  ]
}

const head = [
  ['link', { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' }],
  ['meta', { name: 'description', content: 'gvos — 云原生话务运营平台：软交换编排、实时精确计费、NATS 事件总线、内置风控' }],
  ['link', { rel: 'preconnect', href: 'https://fonts.googleapis.com' }],
  ['link', { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: '' }],
  [
    'link',
    {
      rel: 'stylesheet',
      href: 'https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500&family=IBM+Plex+Sans:wght@400;500;600;700&family=Space+Grotesk:wght@500;600;700&display=swap',
    },
  ],
]

export default defineConfig({
  lang: 'zh-CN',
  title: 'gvos',
  description: '云原生话务运营平台 — 软交换编排 · 实时精确计费 · NATS 事件总线 · 内置风控',
  head,
  appearance: true,
  ignoreDeadLinks: false,
  markdown: {
    lineNumbers: false,
  },
  themeConfig: {
    // Shared shell chrome; locale themeConfig below overrides nav/sidebar copy.
    logo: false,
    siteTitle: 'gvos',
    outline: { level: [2, 3] },
    externalLinkIcon: true,
    socialLinks: [{ icon: 'github', link: CORE_REPO }],
  },

  locales: {
    root: {
      label: '简体中文',
      lang: 'zh-CN',
      themeConfig: {
        nav: [
          { text: '产品', items: [
            { text: '产品体系', link: '/product/intro' },
            { text: '控制台', link: '/product/console' },
            { text: '实测基准', link: '/product/benchmarks' },
          ]},
          { text: '架构', items: [
            { text: '架构总览', link: '/architecture/overview' },
            { text: '状态权威', link: '/architecture/state' },
            { text: '核心数据流', link: '/architecture/dataflow' },
            { text: '事件总线', link: '/architecture/event-bus' },
          ]},
          { text: '使用指南', items: [
            { text: '快速开始', link: '/guide/quick-start' },
            { text: '部署形态', link: '/guide/deployment' },
            { text: '生产集群架构建议', link: '/guide/cluster-architecture' },
            { text: '生产网络与接入', link: '/guide/network-planning' },
            { text: 'Voice Agent', link: '/guide/voice-agents' },
            { text: '运营与验收', link: '/guide/recording-compliance' },
            { text: '开发集成', link: '/guide/api' },
          ]},
          { text: '控制台', link: CONSOLE_REPO },
          { text: 'GitHub', items: [
            { text: 'gvos-core', link: CORE_REPO },
            { text: 'gvos-console', link: CONSOLE_REPO },
          ]},
        ],
        sidebar: {
          '/product/': sidebar('product'),
          '/architecture/': sidebar('architecture'),
          '/guide/': sidebar('guide'),
        },
        outline: { level: [2, 3], label: '本页目录' },
        docFooter: { prev: '上一篇', next: '下一篇' },
        lastUpdated: { text: '最后更新' },
        returnToTop: { text: '回到顶部' },
        darkModeSwitchLabel: '外观',
        sidebarMenuLabel: '菜单',
        lightModeSwitchTitle: '切换到浅色模式',
        darkModeSwitchTitle: '切换到深色模式',
        externalLinkIcon: true,
        socialLinks: [{ icon: 'github', link: CORE_REPO }],
        footer: {
          message: '以 Apache-2.0 发布 · 文档内容策展自 gvos-core / gvos-console 仓库',
          copyright: 'gvos contributors',
        },
        search: {
          provider: 'local',
          options: {
            translations: {
              button: { buttonText: '搜索文档', buttonAriaLabel: '搜索' },
              modal: {
                noResultsText: '没有找到结果',
                resetButtonTitle: '清除查询',
                displayDetails: '显示详情',
                backButtonTitle: '返回',
                footer: { selectText: '选择', navigateText: '切换', closeText: '关闭' },
              },
            },
          },
        },
      },
    },
    en: {
      label: 'English',
      lang: 'en-US',
      link: '/en/',
      themeConfig: {
        nav: [
          { text: 'Product', items: [
            { text: 'Product Family', link: '/en/product/intro' },
            { text: 'Console', link: '/en/product/console' },
            { text: 'Benchmarks', link: '/en/product/benchmarks' },
          ]},
          { text: 'Architecture', items: [
            { text: 'Overview', link: '/en/architecture/overview' },
            { text: 'State Authority', link: '/en/architecture/state' },
            { text: 'Data Flows', link: '/en/architecture/dataflow' },
            { text: 'Event Bus', link: '/en/architecture/event-bus' },
          ]},
          { text: 'Guide', items: [
            { text: 'Quick Start', link: '/en/guide/quick-start' },
            { text: 'Deployment', link: '/en/guide/deployment' },
            { text: 'Production Cluster Architecture', link: '/en/guide/cluster-architecture' },
            { text: 'Network & Access', link: '/en/guide/network-planning' },
            { text: 'Voice Agents', link: '/en/guide/voice-agents' },
            { text: 'Ops & Acceptance', link: '/en/guide/recording-compliance' },
            { text: 'Developer Integration', link: '/en/guide/api' },
          ]},
          { text: 'Console', link: CONSOLE_REPO },
          { text: 'GitHub', items: [
            { text: 'gvos-core', link: CORE_REPO },
            { text: 'gvos-console', link: CONSOLE_REPO },
          ]},
        ],
        sidebar: {
          '/en/product/': sidebarEn('product'),
          '/en/architecture/': sidebarEn('architecture'),
          '/en/guide/': sidebarEn('guide'),
        },
        outline: { level: [2, 3] },
        footer: {
          message: 'Released under Apache-2.0 · Content curated from the gvos-core / gvos-console repos',
          copyright: 'gvos contributors',
        },
        search: {
          provider: 'local',
        },
      },
    },
  },
})
