type FeatureEvent = { name: string; properties: unknown };

declare global {
  interface Window {
    featureEvents?: FeatureEvent[];
  }
}

export function track(name: string, properties: unknown) {
  (window.featureEvents ??= []).push({ name, properties });
}
