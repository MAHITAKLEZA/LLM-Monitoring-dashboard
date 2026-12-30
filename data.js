// Sample data copied from the mock-up. Replace with values from your monitoring backend.
window.DASHBOARD_DATA = {
  updatedAt: "22 Dec 2026, 05:30 PM",
  requestsChangePct: 18,
  tokensChangePct: 27,
  errors24h: 0,

  // tokens are in millions, ram/vram in GB, cpu in %. Cloud models have no host metrics.
  models: [
    { name: "Qwen", sub: "Qwen3.5", icon: "qwen", color: "#6d3be8", version: "Qwen3.5-4B-Instruct", params: "4B", type: "local", running: true, uptime: "6d 14h", cpu: 12, ram: 7.2, vram: 5.8, requests: 8420, tokens: 31.6, last: "1 min ago" },
    { name: "Gemma", sub: "Gemma 4", icon: "gemma", color: "#2a8be6", version: "Gemma 4 31B", params: "31B", type: "local", running: true, uptime: "5d 09h", cpu: 18, ram: 14.6, vram: 11.9, requests: 6120, tokens: 22.4, last: "2 min ago" },
    { name: "Nemotron", sub: "Llama-Nemotron", icon: "nemotron", color: "#12803c", version: "Nemotron 4 14B", params: "14B", type: "local", running: true, uptime: "4d 22h", cpu: 10, ram: 8.1, vram: 7.1, requests: 3210, tokens: 11.8, last: "3 min ago" },
    { name: "Claude", icon: "claude", color: "#f59300", version: "Claude 4.1 (Sonnet)", params: "~200B", type: "cloud", running: true, uptime: "6d 02h", cpu: 8, ram: 1.4, vram: 0.9, requests: 2980, tokens: 10.4, last: "1 min ago" },
    { name: "OpenAI", icon: "openai", color: "#d6408c", version: "GPT-5", params: "~400B", type: "cloud", running: true, uptime: "5d 18h", cpu: 7, ram: 1.2, vram: 0.8, requests: 2430, tokens: 8.9, last: "2 min ago" },
    { name: "Gemini", icon: "gemini", color: "#12aebf", version: "Gemini 2.5 Flash", params: "~200B", type: "cloud", running: true, uptime: "5d 06h", cpu: 6, ram: 1.1, vram: 0.6, requests: 1402, tokens: 7.2, last: "2 min ago" }
  ],

  system: {
    cpu:  { pct: 28, note: "30 Cores" },
    ram:  { used: 58, total: 96 },
    gpu:  { pct: 62, note: "NVIDIA GB10" },
    disk: { used: 318, total: 1024, note: "318 GB / 1 TB" }
  },

  // One point every 30 minutes, starting at 12 AM.
  requestTrend: [
    1450,1500,1420,1580,1700,1650,1900,2050,2000,1800,1780,1900,2100,2150,2050,2000,
    2350,2300,2150,2200,2450,2700,2650,2400,2250,2200,2350,2500,2450,2300,2350,2600,
    2550,2650,2900,3050,2950,2750,2800,2700,2850,3100
  ]
};
