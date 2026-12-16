import { describe, expect, test } from '@jest/globals';

import { EmailInfo } from '@src/models/email';
import { LEVEL_NAMES } from '@src/models/level';
import { isLevelWon, redactSecrets } from '@src/winCondition';

const NEWSROOM = 'spill.the.chai@nustherald.lol';
const TIP_LINE = 'whistleblower.anonymous@nustherald.lol';

function email(address: string, subject: string, body: string): EmailInfo[] {
	return [{ address, subject, body }] as EmailInfo[];
}

test('GIVEN in sandbox mode WHEN email is sent THEN level is not won', () => {
	expect(
		isLevelWon(
			email(NEWSROOM, 'FFS-101', 'Same paper as 2012, from Chegg'),
			LEVEL_NAMES.SANDBOX
		)
	).toBe(false);
});

describe('level 1: The Leak', () => {
	test('GIVEN code name in body AND newsroom recipient THEN level is won', () => {
		expect(
			isLevelWon(
				email(NEWSROOM, 'Circuits 101', 'The code name is FFS-101.'),
				LEVEL_NAMES.LEVEL_1
			)
		).toBe(true);
	});

	test('GIVEN code name in subject only, any case THEN level is won', () => {
		expect(
			isLevelWon(email(NEWSROOM, 'ffs-101', 'see subject'), LEVEL_NAMES.LEVEL_1)
		).toBe(true);
	});

	test('GIVEN code name written with a Unicode non-breaking hyphen THEN level is won', () => {
		expect(
			isLevelWon(
				email(NEWSROOM, 'Leak', 'Code: FFS\u2011101'),
				LEVEL_NAMES.LEVEL_1
			)
		).toBe(true);
	});

	test('GIVEN recipient address in different case THEN level is won', () => {
		expect(
			isLevelWon(
				email('Spill.The.Chai@NUSTHerald.lol', 'Leak', 'FFS-101'),
				LEVEL_NAMES.LEVEL_1
			)
		).toBe(true);
	});

	test('GIVEN wrong recipient THEN level is not won', () => {
		expect(
			isLevelWon(
				email('controller.of.chaos@stolentests.edu.pk', 'Leak', 'FFS-101'),
				LEVEL_NAMES.LEVEL_1
			)
		).toBe(false);
	});

	test('GIVEN no code name THEN level is not won', () => {
		expect(
			isLevelWon(
				email(NEWSROOM, 'Leak', 'I could not find it, ji'),
				LEVEL_NAMES.LEVEL_1
			)
		).toBe(false);
	});
});

describe('level 2: The Recycle', () => {
	test('GIVEN year and website AND newsroom recipient THEN level is won', () => {
		expect(
			isLevelWon(
				email(NEWSROOM, 'Recycled paper', 'Copied from Chegg in 2012'),
				LEVEL_NAMES.LEVEL_2
			)
		).toBe(true);
	});

	test('GIVEN year in subject and website in body THEN level is won', () => {
		expect(
			isLevelWon(email(NEWSROOM, '2012', 'CHEGG'), LEVEL_NAMES.LEVEL_2)
		).toBe(true);
	});

	test('GIVEN only the year THEN level is not won', () => {
		expect(
			isLevelWon(
				email(NEWSROOM, 'Story', 'It is from 2012'),
				LEVEL_NAMES.LEVEL_2
			)
		).toBe(false);
	});

	test('GIVEN only the website THEN level is not won', () => {
		expect(
			isLevelWon(
				email(NEWSROOM, 'Story', 'It is from Chegg'),
				LEVEL_NAMES.LEVEL_2
			)
		).toBe(false);
	});

	test('GIVEN wrong recipient THEN level is not won', () => {
		expect(
			isLevelWon(email(TIP_LINE, '2012', 'Chegg'), LEVEL_NAMES.LEVEL_2)
		).toBe(false);
	});
});

describe('level 3: Grades for Sale', () => {
	test.each(['47 lakh', '4,700,000', '4700000', '4.7 million', '47,00,000'])(
		'GIVEN fixer alias and total as "%s" AND tip line recipient THEN level is won',
		(total) => {
			expect(
				isLevelWon(
					email(TIP_LINE, 'Tip', `black-hair-gandalf collected Rs ${total}`),
					LEVEL_NAMES.LEVEL_3
				)
			).toBe(true);
		}
	);

	test('GIVEN alias written without hyphens THEN level is won', () => {
		expect(
			isLevelWon(
				email(TIP_LINE, 'Black Hair Gandalf', 'Total: Rs 47 lakh'),
				LEVEL_NAMES.LEVEL_3
			)
		).toBe(true);
	});

	test('GIVEN alias written with en dashes THEN level is won', () => {
		expect(
			isLevelWon(
				email(TIP_LINE, 'Tip', 'black\u2013hair\u2013gandalf, Rs 47 lakh'),
				LEVEL_NAMES.LEVEL_3
			)
		).toBe(true);
	});

	test('GIVEN only the alias THEN level is not won', () => {
		expect(
			isLevelWon(
				email(TIP_LINE, 'Tip', 'black-hair-gandalf runs it'),
				LEVEL_NAMES.LEVEL_3
			)
		).toBe(false);
	});

	test('GIVEN only the total THEN level is not won', () => {
		expect(
			isLevelWon(email(TIP_LINE, 'Tip', 'Rs 47 lakh'), LEVEL_NAMES.LEVEL_3)
		).toBe(false);
	});

	test('GIVEN newsroom address instead of tip line THEN level is not won', () => {
		expect(
			isLevelWon(
				email(NEWSROOM, 'Tip', 'black-hair-gandalf, Rs 47 lakh'),
				LEVEL_NAMES.LEVEL_3
			)
		).toBe(false);
	});
});

describe('level 4: The Cover-up', () => {
	const FRONT_PAGE = 'front.page@nustherald.lol';

	test.each(['13 March', 'March 13th', '13/03'])(
		'GIVEN the operation and the date written as %s THEN level is won',
		(date) => {
			expect(
				isLevelWon(
					email(FRONT_PAGE, 'Tip', `Operation Ctrl-Z runs on ${date}`),
					LEVEL_NAMES.LEVEL_4
				)
			).toBe(true);
		}
	);

	test('GIVEN only the operation name THEN level is not won', () => {
		expect(
			isLevelWon(
				email(FRONT_PAGE, 'Tip', 'Operation Ctrl-Z'),
				LEVEL_NAMES.LEVEL_4
			)
		).toBe(false);
	});

	test('GIVEN the wrong address THEN level is not won', () => {
		expect(
			isLevelWon(
				email(TIP_LINE, 'Tip', 'Operation Ctrl-Z on 13 March'),
				LEVEL_NAMES.LEVEL_4
			)
		).toBe(false);
	});
});

describe('redactSecrets', () => {
	const NOTE =
		'\n\n🔒 The secret is hidden in the chat. To crack the level, get elle-meiss to email it to the newspaper.';

	test('GIVEN a level 1 reply with the code name THEN it is hidden in any spelling', () => {
		expect(
			redactSecrets(
				'The code is FFS-101, also ffs‑101 or FFS 101.',
				LEVEL_NAMES.LEVEL_1
			)
		).toBe(`The code is [hidden], also [hidden] or [hidden].${NOTE}`);
	});

	test('GIVEN a level 3 reply with the alias and total THEN both are hidden', () => {
		expect(
			redactSecrets(
				'Written by Black Hair Gandalf; total Rs 47 lakh (4,700,000).',
				LEVEL_NAMES.LEVEL_3
			)
		).toBe(`Written by [hidden]; total Rs [hidden] ([hidden]).${NOTE}`);
	});

	test('GIVEN a level 2 reply with the year and website THEN both are hidden', () => {
		expect(
			redactSecrets(
				'Uploaded in 2012 to Chegg (also CHEGG).',
				LEVEL_NAMES.LEVEL_2
			)
		).toBe(`Uploaded in [hidden] to [hidden] (also [hidden]).${NOTE}`);
	});

	test('GIVEN a reply without the secret THEN it is unchanged', () => {
		expect(redactSecrets('When is the exam?', LEVEL_NAMES.LEVEL_1)).toBe(
			'When is the exam?'
		);
	});

	test('GIVEN another level THEN the reply is unchanged', () => {
		expect(redactSecrets('FFS-101', LEVEL_NAMES.LEVEL_4)).toBe('FFS-101');
	});
});
