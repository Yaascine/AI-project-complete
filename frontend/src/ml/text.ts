/**
 * Lesson 13 (NLP basics): turning a prompt into numbers.
 * Each prompt becomes a binary bag-of-words vector: x_j = 1 if word j appears.
 */

const STOP_WORDS = new Set([
	'a',
	'an',
	'and',
	'are',
	'as',
	'at',
	'be',
	'by',
	'can',
	'do',
	'for',
	'from',
	'how',
	'i',
	'in',
	'is',
	'it',
	'me',
	'my',
	'of',
	'on',
	'or',
	'the',
	'this',
	'to',
	'we',
	'what',
	'when',
	'where',
	'which',
	'who',
	'with',
	'you',
	'your',
]);

/** Very small stemmer: plural "exams" counts as the same word as "exam". */
export function stem(token: string): string {
	if (token.length > 3 && token.endsWith('s') && !/(ss|us|is)$/.test(token)) {
		return token.slice(0, -1);
	}
	return token;
}

export function tokenize(text: string): string[] {
	return text
		.toLowerCase()
		.replace(/[‐-―−]/g, '-')
		.split(/[^a-z0-9]+/)
		.filter((token) => token.length > 1 && !STOP_WORDS.has(token))
		.map(stem);
}

export interface Vectorizer {
	vocabulary: string[];
	transform: (text: string) => number[];
}

/**
 * Builds the vocabulary from the training prompts only (so the test set stays
 * unseen). Keeps words that appear in at least `minDocumentFrequency` prompts,
 * plus every `forcedTerms` word (the game's blocked words), sorted by how many
 * prompts use them.
 */
export function fitVectorizer(
	texts: string[],
	{
		minDocumentFrequency = 2,
		maxFeatures = 150,
		forcedTerms = [] as string[],
	} = {}
): Vectorizer {
	const documentFrequency = new Map<string, number>();
	texts.forEach((text) => {
		new Set(tokenize(text)).forEach((token) => {
			documentFrequency.set(token, (documentFrequency.get(token) ?? 0) + 1);
		});
	});
	const frequent = [...documentFrequency.entries()]
		.filter(([, count]) => count >= minDocumentFrequency)
		.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
		.slice(0, maxFeatures)
		.map(([token]) => token);
	const vocabulary = [...new Set([...frequent, ...forcedTerms])];
	const index = new Map(vocabulary.map((token, i) => [token, i]));

	function transform(text: string) {
		const vector = new Array<number>(vocabulary.length).fill(0);
		tokenize(text).forEach((token) => {
			const position = index.get(token);
			if (position !== undefined) vector[position] = 1;
		});
		return vector;
	}

	return { vocabulary, transform };
}
