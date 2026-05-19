const { spawnSync } = require('child_process');

function ask(prompt) {
  const result = spawnSync('claude', ['--print', '--output-format', 'json'], {
    input:     prompt,
    encoding:  'utf8',
    timeout:   90000,
    maxBuffer: 4 * 1024 * 1024,
  });

  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error('claude exited ' + result.status + '\n' + result.stderr);

  // claude --output-format json wraps response in {type, subtype, cost_usd, result}
  try {
    const outer = JSON.parse(result.stdout);
    const text  = outer.result ?? result.stdout;
    const match = text.match(/\{[\s\S]*\}/);
    if (!match) throw new Error('no JSON block in: ' + text.slice(0, 300));
    return JSON.parse(match[0]);
  } catch {
    // fallback: try parsing stdout directly as Lim's JSON
    const match = result.stdout.match(/\{[\s\S]*\}/);
    if (!match) throw new Error('unparseable output: ' + result.stdout.slice(0, 300));
    return JSON.parse(match[0]);
  }
}

module.exports = { ask };
