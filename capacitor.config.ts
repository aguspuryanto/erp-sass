import type { CapacitorConfig } from "@capacitor/cli";
const config: CapacitorConfig = {
  appId: "id.ezytekno.eerp",
  appName: "e-ERP",
  webDir: "out",
  server: { androidScheme: "https" },
  plugins: { StatusBar: { overlaysWebView: false } }
};
export default config;
