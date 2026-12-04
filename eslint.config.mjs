import { defineConfig, globalIgnores } from 'eslint/config'
import nextVitals from 'eslint-config-next/core-web-vitals'
import nextTs from 'eslint-config-next/typescript'

export default defineConfig([
	...nextVitals,
	...nextTs,
	{
		// eslint-plugin-react-hooks 7 (shipped with eslint-config-next 16) adds the
		// React Compiler rules. They flag ~220 existing call sites that ran fine on
		// Next 15; keep them visible as warnings until those are cleaned up.
		rules: {
			'react-hooks/purity': 'warn',
			'react-hooks/set-state-in-effect': 'warn',
			'react-hooks/refs': 'warn',
			'react-hooks/preserve-manual-memoization': 'warn',
			'react-hooks/immutability': 'warn',
		},
	},
	globalIgnores([
		'mini-services/**',
		'node_modules/**',
		'.next/**',
		'.next-*/**',
		'.next-builds/**',
		'graphify-out/**',
		'public/**',
		'wordpress-plugin/**',
		'next-env.d.ts',
	]),
	{
		files: ['app/**/*.ts', 'app/**/*.tsx', 'lib/**/*.ts', 'worker/**/*.ts', 'components/**/*.tsx'],
		ignores: [
			'lib/ai/llm/**',
			'lib/ai/openrouter.ts',
			'lib/ai/chat-engine.ts',
			'lib/agent/turn/reply.ts',
			'lib/bookings/chat-orchestrator.ts',
			'lib/courses/chat-orchestrator.ts',
			'lib/improvement/model.ts',
			'lib/skills/engine.ts',
			'lib/vigento/workspace-agent.ts',
			'app/api/admin/vigento/route.ts',
		],
		rules: {
			'no-restricted-imports': ['error', {
				paths: [{
					name: '@/lib/ai/openrouter',
					importNames: ['chatCompletion', 'streamChat', 'streamChatWithRetry'],
					message: 'Auxiliary model calls go through auxCompletion (lib/ai/llm/aux.ts): budget check, economical tier and per-turn cost accounting.',
				}],
			}],
		},
	},
	{
		files: ['lib/agent/**/*.ts'],
		ignores: ['lib/agent/parsers/**'],
		rules: {
			'no-restricted-syntax': ['error', {
				selector: 'Literal[regex.pattern=/[\\u0600-\\u06FF]/]',
				message: 'No Persian intent regexes in the agent core. Meaning comes from the turn-understanding layer; shape-certain parsers (phone, postal code, digits) live in lib/agent/parsers/. The legacy regex budget is enforced by tests/regex-budget.test.ts.',
			}],
		},
	},
])
