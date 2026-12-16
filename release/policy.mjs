import { analyzeCommits as analyze } from '@semantic-release/commit-analyzer'

export const preset = 'conventionalcommits'

export async function analyzeCommits(options, context) {
  const major = Number(context.lastRelease.version.split('.')[0])
  if (options.production) {
    if (major !== 0) throw new Error('La première version de production existe déjà.')
    return 'major'
  }

  const bump = await analyze(
    {
      preset,
      releaseRules: [
        { breaking: true, release: 'major' },
        { type: 'perf', release: 'patch' },
        ...['refactor', 'docs', 'test', 'style', 'build', 'ci', 'chore'].map((type) => ({
          type,
          release: false,
        })),
      ],
    },
    context,
  )
  return major === 0 && bump === 'major' ? 'minor' : bump
}
