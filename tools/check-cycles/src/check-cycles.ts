import { execSync } from 'node:child_process';

// --- Types ---

interface TurboPackagesResponse {
  data: {
    packages: {
      items: Array<{
        name: string;
        path: string;
        directDependencies: {
          items: Array<{ name: string }>;
        };
      }>;
    };
  };
}

// --- CLI argument parsing ---

function parseArgs(argv: string[]): { base?: string; head?: string } {
  const args: { base?: string; head?: string } = {};
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === '--base' && argv[i + 1]) {
      args.base = argv[++i];
    } else if (argv[i] === '--head' && argv[i + 1]) {
      args.head = argv[++i];
    } else if (argv[i]?.startsWith('--base=')) {
      args.base = argv[i].slice('--base='.length);
    } else if (argv[i]?.startsWith('--head=')) {
      args.head = argv[i].slice('--head='.length);
    }
  }
  return args;
}

// --- Turbo query helpers ---

function runTurboQuery(query: string): {
  stdout: string;
  stderr: string;
  exitCode: number;
} {
  try {
    const stdout = execSync(`npx turbo query "${query}"`, {
      encoding: 'utf-8',
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    return { stdout, stderr: '', exitCode: 0 };
  } catch (err: any) {
    return {
      stdout: err.stdout ?? '',
      stderr: err.stderr ?? '',
      exitCode: err.status ?? 1,
    };
  }
}

interface PackageInfo {
  name: string;
  path: string;
  deps: Set<string>;
}

function fetchPackages(): PackageInfo[] | { turboCycleError: string } {
  const query = `query { packages { items { name path directDependencies { items { name } } } } }`;
  const result = runTurboQuery(query);

  if (result.exitCode !== 0) {
    // Turbo itself detected a cycle in the package graph
    const cycleMatch = result.stderr.match(
      /Cyclic dependency detected:\s*\n\s*(.*?)(?:\n\n|\n\s*The cycle)/s,
    );
    if (cycleMatch) {
      return { turboCycleError: result.stderr };
    }
    throw new Error(
      `turbo query failed (exit ${result.exitCode}):\n${result.stderr}`,
    );
  }

  const json: TurboPackagesResponse = JSON.parse(result.stdout);

  return json.data.packages.items
    .filter(pkg => pkg.name !== '//')
    .map(pkg => ({
      name: pkg.name,
      path: pkg.path,
      deps: new Set(
        pkg.directDependencies.items
          .filter(d => d.name !== '//')
          .map(d => d.name),
      ),
    }));
}

function buildDependencyGraph(
  packages: PackageInfo[],
): Map<string, Set<string>> {
  const graph = new Map<string, Set<string>>();
  for (const pkg of packages) {
    graph.set(pkg.name, pkg.deps);
  }
  return graph;
}

// --- Affected package detection via git diff ---

function findAffectedPackages(
  base: string,
  head: string,
  packages: PackageInfo[],
): Set<string> {
  const raw = execSync(`git diff --name-only ${base}...${head}`, {
    encoding: 'utf-8',
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  const changedFiles = raw
    .split('\n')
    .map(f => f.trim().replace(/\\/g, '/'))
    .filter(Boolean);

  const affected = new Set<string>();

  // Sort packages by path length descending so more specific paths match first
  const sorted = [...packages].sort((a, b) => b.path.length - a.path.length);

  for (const file of changedFiles) {
    for (const pkg of sorted) {
      if (!pkg.path) continue;
      const pkgPath = pkg.path.replace(/\\/g, '/');
      if (file.startsWith(pkgPath + '/') || file === pkgPath) {
        affected.add(pkg.name);
        break;
      }
    }
  }

  return affected;
}

// --- Tarjan's SCC algorithm ---

function findSCCs(graph: Map<string, Set<string>>): string[][] {
  let index = 0;
  const stack: string[] = [];
  const onStack = new Set<string>();
  const indices = new Map<string, number>();
  const lowlinks = new Map<string, number>();
  const sccs: string[][] = [];

  function strongconnect(node: string) {
    indices.set(node, index);
    lowlinks.set(node, index);
    index++;
    stack.push(node);
    onStack.add(node);

    const deps = graph.get(node) ?? new Set();
    for (const dep of deps) {
      // Only traverse nodes that exist in the graph (workspace packages)
      if (!graph.has(dep)) continue;

      if (!indices.has(dep)) {
        strongconnect(dep);
        lowlinks.set(node, Math.min(lowlinks.get(node)!, lowlinks.get(dep)!));
      } else if (onStack.has(dep)) {
        lowlinks.set(node, Math.min(lowlinks.get(node)!, indices.get(dep)!));
      }
    }

    if (lowlinks.get(node) === indices.get(node)) {
      const scc: string[] = [];
      let w: string;
      do {
        w = stack.pop()!;
        onStack.delete(w);
        scc.push(w);
      } while (w !== node);

      // Only keep SCCs with more than one node (actual cycles)
      if (scc.length > 1) {
        sccs.push(scc);
      }
    }
  }

  for (const node of graph.keys()) {
    if (!indices.has(node)) {
      strongconnect(node);
    }
  }

  return sccs;
}

// --- Cycle path reconstruction ---

function reconstructCyclePaths(
  scc: string[],
  graph: Map<string, Set<string>>,
): string[] {
  const members = new Set(scc);
  const paths: string[] = [];

  // Show edges within the SCC to illustrate the cycle
  for (const node of scc) {
    const deps = graph.get(node) ?? new Set();
    for (const dep of deps) {
      if (members.has(dep)) {
        paths.push(`  ${node} → ${dep}`);
      }
    }
  }

  return paths;
}

// --- Main ---

function main() {
  const args = parseArgs(process.argv);

  console.log('Fetching dependency graph via turbo query...');
  const packagesOrError = fetchPackages();

  // Turbo itself detected a cycle — report it and exit
  if ('turboCycleError' in packagesOrError) {
    console.error('Turbo detected a cyclic dependency in the package graph:\n');

    // Extract and display the cycle details from turbo's error
    const stderr = packagesOrError.turboCycleError;
    const lines = stderr.split('\n');
    for (const line of lines) {
      if (
        line.includes('Cyclic dependency') ||
        line.includes('cycle can be broken') ||
        /^\s+\{.*\}/.test(line) ||
        /^\s+@/.test(line)
      ) {
        console.error(line);
      }
    }
    console.error('');
    process.exit(1);
  }

  const packages = packagesOrError;
  const graph = buildDependencyGraph(packages);
  console.log(`Found ${graph.size} workspace packages.\n`);

  // Optionally find affected packages via git diff
  let affected: Set<string> | undefined;
  if (args.base && args.head) {
    console.log(`Finding affected packages (${args.base}...${args.head})...`);
    affected = findAffectedPackages(args.base, args.head, packages);
    console.log(`Found ${affected.size} affected packages.\n`);
  } else if (args.base || args.head) {
    console.error('Both --base and --head must be provided together.');
    process.exit(2);
  }

  // Find all strongly connected components (cycles)
  const sccs = findSCCs(graph);

  // Filter to cycles involving affected packages if specified
  const relevantSCCs = affected
    ? sccs.filter(scc => scc.some(pkg => affected!.has(pkg)))
    : sccs;

  if (relevantSCCs.length === 0) {
    if (affected) {
      console.log('No circular dependencies found among affected packages.');
    } else {
      console.log('No circular dependencies found.');
    }
    process.exit(0);
  }

  console.error(`Found ${relevantSCCs.length} circular dependency cycle(s):\n`);

  for (let i = 0; i < relevantSCCs.length; i++) {
    const scc = relevantSCCs[i];
    console.error(`Cycle ${i + 1} (${scc.length} packages):`);
    console.error(`  Packages: ${scc.join(', ')}`);
    const edges = reconstructCyclePaths(scc, graph);
    console.error('  Edges:');
    for (const edge of edges) {
      console.error(edge);
    }
    if (affected) {
      const involvedAffected = scc.filter(pkg => affected!.has(pkg));
      console.error(`  Affected: ${involvedAffected.join(', ')}`);
    }
    console.error('');
  }

  process.exit(1);
}

main();
