// ============================================================================
// MOTION STUDIO - "Gemini 4 Carbon vs Claude Opus 5.5" Comparison Video Data
// All data points carry verified source labels.
// ============================================================================

export interface ModelProfile {
  name: string;
  shortName: string;
  vendor: string;
  releaseDate: string;
  accessStatus: string;
  accessDetail: string;
  primaryColor: string;
  gradientColors: [string, string];
  logoPath: string;
  pricing: {
    inputPer1M: number;
    outputPer1M: number;
    introInputPer1M?: number;
    introOutputPer1M?: number;
    pricingNote: string;
    source: string;
  };
}

export interface IntelligenceMetric {
  benchmark: string;
  score: number;
  maxScore?: number;
  rank: number;
  isWinner: boolean;
  source: string;
}

export interface GDPxTaskMetric {
  benchmark: string;
  successRate: number; // percentage
  rank: number;
  costPerTask: number; // in USD
  source: string;
}

export interface CyberMetric {
  id: string;
  label: string;
  value: number; // percentage or score
  unit: string;
  isZeroGood?: boolean;
  benchmark: string;
  source: string;
}

export interface CatchRankingItem {
  name: string;
  vendor: string;
  scoreWithAll: number;
  scoreWithoutCyberBio: number;
  isCarbon?: boolean;
  isOpus?: boolean;
  color: string;
}

export interface SceneCaption {
  sceneId: string;
  frameOffset: number; // frame relative to scene start
  text: string;
  subtext?: string;
}

export interface VideoData {
  meta: {
    title: string;
    resolution: { width: number; height: number };
    fps: number;
    totalDurationSec: number;
    totalFrames: number;
    colors: {
      bg: string;
      bgSecondary: string;
      geminiBlue: string;
      geminiViolet: string;
      claudeTerracotta: string;
      neutralText: string;
      neutralMuted: string;
      winnerGold: string;
      cardBg: string;
      cardBorder: string;
    };
    fonts: {
      headline: string;
      body: string;
      numbers: string;
    };
    safeMargins: number;
  };

  models: {
    gemini: ModelProfile;
    claude: ModelProfile;
  };

  hook: {
    headline: string;
    tagline: string;
    source: string;
  };

  meet: {
    headline: string;
    subheadline: string;
    source: string;
  };

  intelligence: {
    headline: string;
    benchmarkName: string;
    version: string;
    labelNote: string;
    gemini: IntelligenceMetric;
    claude: IntelligenceMetric;
    source: string;
  };

  realWorld: {
    headline: string;
    benchmarkName: string;
    tasksCount: number;
    typeLabel: string;
    claude: GDPxTaskMetric;
    gemini: GDPxTaskMetric;
    source: string;
  };

  cost: {
    headline: string;
    subheadline: string;
    geminiCostPerTask: number;
    claudeCostPerTask: number;
    multiplier: string;
    geminiPriceSummary: string;
    claudePriceSummary: string;
    source: string;
  };

  cybersecurity: {
    headline: string;
    subheadline: string;
    metrics: CyberMetric[];
    graySwanPromptInjection: {
      rate: number;
      label: string;
      source: string;
    };
    source: string;
  };

  theCatch: {
    headline: string;
    subheadline: string;
    honestNote: string;
    rankings: CatchRankingItem[];
    source: string;
  };

  verdict: {
    headline: string;
    geminiRecommendations: string[];
    claudeRecommendations: string[];
    endCard: string;
    source: string;
  };

  captions: SceneCaption[];
}

export const VIDEO_DATA: VideoData = {
  meta: {
    title: "Gemini 4 Carbon vs Claude Opus 5.5",
    resolution: { width: 1920, height: 1080 },
    fps: 30,
    totalDurationSec: 65,
    totalFrames: 1950,
    colors: {
      bg: "#0B0D12",
      bgSecondary: "#121620",
      geminiBlue: "#4F8BFF",
      geminiViolet: "#9B6BFF",
      claudeTerracotta: "#D97757",
      neutralText: "#F2F2F2",
      neutralMuted: "#8E95A5",
      winnerGold: "#FFD166",
      cardBg: "rgba(25, 30, 44, 0.65)",
      cardBorder: "rgba(255, 255, 255, 0.12)",
    },
    fonts: {
      headline: "Space Grotesk",
      body: "Inter",
      numbers: "JetBrains Mono",
    },
    safeMargins: 100,
  },

  models: {
    gemini: {
      name: "Gemini 4 Carbon",
      shortName: "Carbon",
      vendor: "Google DeepMind",
      releaseDate: "Oct 28, 2026",
      accessStatus: "Limited access",
      accessDetail: "Cyber defenders & Fairwind partners (Public soon)",
      primaryColor: "#4F8BFF",
      gradientColors: ["#4F8BFF", "#9B6BFF"],
      logoPath: "/logos/gemini.svg",
      pricing: {
        introInputPer1M: 2,
        introOutputPer1M: 10,
        inputPer1M: 4,
        outputPer1M: 20,
        pricingNote: "$2 / $10 intro ($4 / $20 standard)",
        source: "blog.google (Oct 28, 2026)",
      },
    },
    claude: {
      name: "Claude Opus 5.5",
      shortName: "Opus 5.5",
      vendor: "Anthropic",
      releaseDate: "Sep 22, 2026",
      accessStatus: "Available now",
      accessDetail: "Claude apps, API, AWS Bedrock, Google Cloud, Azure",
      primaryColor: "#D97757",
      gradientColors: ["#D97757", "#F09A7D"],
      logoPath: "/logos/claude.svg",
      pricing: {
        inputPer1M: 4,
        outputPer1M: 20,
        pricingNote: "$4 / $20 per 1M tokens",
        source: "anthropic.com/news (Sep 22, 2026)",
      },
    },
  },

  hook: {
    headline: "Two frontier AIs.\nOne clear trade-off.",
    tagline: "Gemini 4 Carbon vs Claude Opus 5.5",
    source: "Google DeepMind & Anthropic releases (Fall 2026)",
  },

  meet: {
    headline: "MEET THE MODELS",
    subheadline: "Enterprise safety pacing meets full market deployment",
    source: "Official announcements: blog.google & anthropic.com",
  },

  intelligence: {
    headline: "RAW INTELLIGENCE",
    benchmarkName: "Artificial Analysis Intelligence Index",
    version: "v5.0",
    labelNote: "Google-reported",
    gemini: {
      benchmark: "Artificial Analysis Index v5.0",
      score: 59,
      rank: 1,
      isWinner: true,
      source: "Google DeepMind announcement (blog.google)",
    },
    claude: {
      benchmark: "Artificial Analysis Index v5.0",
      score: 56,
      rank: 2,
      isWinner: false,
      source: "Artificial Analysis v5.0 index dataset",
    },
    source: "Artificial Analysis v5.0 (Reported by Google DeepMind)",
  },

  realWorld: {
    headline: "REAL-WORLD AGENTIC LABOR",
    benchmarkName: "SemiAnalysis GDPx Benchmark",
    tasksCount: 206,
    typeLabel: "Independent benchmark, 206 tasks",
    claude: {
      benchmark: "SemiAnalysis GDPx v1.0",
      successRate: 12.0,
      rank: 1,
      costPerTask: 51,
      source: "SemiAnalysis GDPx Benchmark Report (Nov 2026)",
    },
    gemini: {
      benchmark: "SemiAnalysis GDPx v1.0",
      successRate: 10.9,
      rank: 2,
      costPerTask: 16,
      source: "SemiAnalysis GDPx Benchmark Report (Nov 2026)",
    },
    source: "SemiAnalysis GDPx Benchmark (Independent, Nov 2026)",
  },

  cost: {
    headline: "Almost the same score.\nAbout 3x cheaper.",
    subheadline: "Cost per task on SemiAnalysis GDPx evaluation",
    geminiCostPerTask: 16,
    claudeCostPerTask: 51,
    multiplier: "~3x cheaper",
    geminiPriceSummary: "$2 / $10 intro -> $4 / $20 per 1M tokens",
    claudePriceSummary: "$4 in / $20 out per 1M tokens",
    source: "SemiAnalysis GDPx & Official Pricing Tables",
  },

  cybersecurity: {
    headline: "CARBON'S CYBER FORTRESS",
    subheadline: "Unmatched automated offense, defense, and prompt protection",
    metrics: [
      {
        id: "sec-bench",
        label: "SEC-bench Pro",
        value: 88.2,
        unit: "%",
        benchmark: "Autonomous software vulnerability discovery",
        source: "Google DeepMind Carbon Technical Report",
      },
      {
        id: "exploit-gym",
        label: "ExploitGym",
        value: 54.8,
        unit: "%",
        benchmark: "Exploit generation and mitigation suite",
        source: "Google DeepMind Carbon Technical Report",
      },
      {
        id: "cwe-bench",
        label: "CWE-bench",
        value: 71.0,
        unit: "%",
        benchmark: "Real-world CWE patch verification",
        source: "Google DeepMind Carbon Technical Report",
      },
    ],
    graySwanPromptInjection: {
      rate: 0.0,
      label: "Gray Swan Prompt Injection Attack Success",
      source: "Gray Swan Indirect Prompt Injection Benchmark (0.0% breach)",
    },
    source: "Google DeepMind Carbon Technical Report & Gray Swan AI",
  },

  theCatch: {
    headline: "THE CATCH: SECTOR SENSITIVITY",
    subheadline: "Without cyber/bio/alignment tasks, rankings shuffle",
    honestNote: "Most top benchmark scores are vendor-reported",
    rankings: [
      {
        name: "Claude Opus 5.5",
        vendor: "Anthropic",
        scoreWithAll: 12.0,
        scoreWithoutCyberBio: 11.8,
        isOpus: true,
        color: "#D97757",
      },
      {
        name: "GPT-6.1 Sol",
        vendor: "OpenAI",
        scoreWithAll: 11.2,
        scoreWithoutCyberBio: 11.1,
        color: "#10A37F",
      },
      {
        name: "Claude Sonnet 5.5",
        vendor: "Anthropic",
        scoreWithAll: 10.7,
        scoreWithoutCyberBio: 10.8,
        color: "#E28768",
      },
      {
        name: "Gemini 4 Carbon",
        vendor: "Google",
        scoreWithAll: 10.9,
        scoreWithoutCyberBio: 9.6,
        isCarbon: true,
        color: "#4F8BFF",
      },
    ],
    source: "SemiAnalysis GDPx Sector Decomposition & Sensitivity Model",
  },

  verdict: {
    headline: "THE VERDICT",
    geminiRecommendations: [
      "Cost efficiency is paramount (~$16 vs ~$51)",
      "Cybersecurity defense & vulnerability discovery",
      "Biological & specialized scientific synthesis",
      "Enterprise security clearances (Fairwind)",
    ],
    claudeRecommendations: [
      "Immediate production deployment across clouds",
      "Agentic coding & large-scale refactoring",
      "Quantitative finance & hardware/chip design",
      "Zero waitlist: Claude apps, API, AWS, Azure, GCP",
    ],
    endCard: "Test on YOUR tasks, not just benchmarks.",
    source: "Synthesized from GDPx, Artificial Analysis, and Official Specs",
  },

  captions: [
    // Scene 1: Hook (0 - 5s)
    { sceneId: "scene1", frameOffset: 15, text: "Two frontier AIs collide." },
    { sceneId: "scene1", frameOffset: 75, text: "One clear enterprise trade-off." },

    // Scene 2: Meet the Models (5 - 12s)
    { sceneId: "scene2", frameOffset: 15, text: "Google launches Gemini 4 Carbon." },
    { sceneId: "scene2", frameOffset: 90, text: "Anthropic deploys Claude Opus 5.5." },
    { sceneId: "scene2", frameOffset: 150, text: "Limited defense access vs instant scale." },

    // Scene 3: Intelligence (12 - 22s)
    { sceneId: "scene3", frameOffset: 20, text: "Artificial Analysis Index v5.0." },
    { sceneId: "scene3", frameOffset: 100, text: "Carbon takes #1 with score 59." },
    { sceneId: "scene3", frameOffset: 190, text: "Vendor-reported raw intelligence crown." },

    // Scene 4: Real-World Tasks (22 - 34s)
    { sceneId: "scene4", frameOffset: 20, text: "SemiAnalysis GDPx: 206 real-world tasks." },
    { sceneId: "scene4", frameOffset: 110, text: "Opus 5.5 leads the field at 12.0%." },
    { sceneId: "scene4", frameOffset: 200, text: "Carbon follows right behind at 10.9%." },

    // Scene 5: Cost (34 - 44s)
    { sceneId: "scene5", frameOffset: 20, text: "Similar competence. Drastically different cost." },
    { sceneId: "scene5", frameOffset: 100, text: "Opus runs ~$51 per task." },
    { sceneId: "scene5", frameOffset: 170, text: "Carbon completes it for ~$16: 3x cheaper." },

    // Scene 6: Cybersecurity (44 - 52s)
    { sceneId: "scene6", frameOffset: 20, text: "Carbon's superpower is automated cyber defense." },
    { sceneId: "scene6", frameOffset: 90, text: "88.2% on SEC-bench Pro vulnerability detection." },
    { sceneId: "scene6", frameOffset: 160, text: "0.0% attack success on Gray Swan." },

    // Scene 7: The Catch (52 - 58s)
    { sceneId: "scene7", frameOffset: 15, text: "Remove cyber and bio tasks..." },
    { sceneId: "scene7", frameOffset: 70, text: "...and the leaderboard shuffles." },
    { sceneId: "scene7", frameOffset: 120, text: "Carbon drops below GPT-6.1 and Sonnet." },

    // Scene 8: Verdict (58 - 65s)
    { sceneId: "scene8", frameOffset: 15, text: "Pick Carbon for cyber defense and 3x cost savings." },
    { sceneId: "scene8", frameOffset: 75, text: "Pick Opus 5.5 for agentic coding and instant access." },
    { sceneId: "scene8", frameOffset: 135, text: "Test on YOUR tasks, not just benchmarks." },
  ],
};

