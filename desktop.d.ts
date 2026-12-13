export {};
declare global {
  interface Window {
    artemlinkDesktop?: {
      isDesktop: true;
      appName: string;
      chooseUploadFolder: () => Promise<string | null>;
      getServerSettings: () => Promise<{ memoryMb: number; cpuMode: "eco" | "balanced" | "performance" }>;
      saveServerSettings: (settings: { memoryMb: number; cpuMode: "eco" | "balanced" | "performance" }) => Promise<{ ok: boolean; message?: string }>;
      getServerStatus: () => Promise<{ running: boolean; pid: number | null; memoryMb: number; cpuMode: string }>;
    };
  }
}
