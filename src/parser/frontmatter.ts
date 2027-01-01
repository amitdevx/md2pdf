import matter from 'gray-matter';
import { load } from 'js-yaml';

const blockExecutableEngine = () => {
  throw new Error('JavaScript/CoffeeScript frontmatter engines are disabled. Use YAML frontmatter instead.');
};

export function parseFrontmatter(markdown: string) {
  return matter(markdown, {
    engines: {
      // Use the patched direct dependency even when a consumer retains an older nested YAML parser.
      yaml: (input: string) => load(input) as Record<string, unknown>,
      js: blockExecutableEngine,
      javascript: blockExecutableEngine,
      coffee: blockExecutableEngine,
      coffeescript: blockExecutableEngine,
      cson: blockExecutableEngine,
    },
  });
}
