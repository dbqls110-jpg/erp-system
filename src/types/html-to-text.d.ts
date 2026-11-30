declare module "html-to-text" {
  export function compile(options: {
    wordwrap: false;
    preserveNewlines: boolean;
    limits: { maxDepth: number; maxChildNodes: number };
    selectors: Array<{ selector: string; format: "skip" }>;
  }): (html: string) => string;
}
