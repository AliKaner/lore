// English plurals: "1 word", "0 words", "2 words". Counts arrive as numbers or
// as already formatted strings ("1", "1,234"), so compare the text.
export const one = (n: string | number) => String(n) === "1";

// `n` with the noun in its singular or plural form: "1 word", "3 words".
export const count = (n: string | number, singular: string, plural = `${singular}s`) => `${n} ${one(n) ? singular : plural}`;
