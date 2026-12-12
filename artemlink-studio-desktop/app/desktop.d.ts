export {};
declare global {
  interface Window { artemlinkDesktop?: { isDesktop: true; appName: string; chooseUploadFolder: () => Promise<string | null> } }
}
