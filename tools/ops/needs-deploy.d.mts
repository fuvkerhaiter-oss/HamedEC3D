export function affectsWebsite(file: string): boolean;
export function decide(files: readonly string[] | null): "build" | "skip";
