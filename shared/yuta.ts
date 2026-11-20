// 「ユウタ」と読める名前かを判定する(yujuta / yujuuta / yujyuta / ユジュウタ / ゆうた など)
const KANA: [RegExp, string][] = [
  [/[じぢ]ゅ/g, "ju"],
  [/[じぢ]/g, "ji"],
  [/ゆ/g, "yu"],
  [/ゅ/g, "yu"],
  [/う/g, "u"],
  [/た/g, "ta"],
  [/[ーっ〜~]/g, ""],
];

/** 読みのキー。例: "Yujyuta" → "yujuta"、"ユウタ" → "yuta" */
export function readingKey(name: string): string {
  let s = name.normalize("NFKC").toLowerCase();
  // カタカナ → ひらがな
  s = s.replace(/[ァ-ヶ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60));
  for (const [re, to] of KANA) s = s.replace(re, to);
  s = s.replace(/[^a-z]/g, "");
  s = s.replace(/[jz]y/g, "j").replace(/zu?j/g, "j");
  s = s.replace(/([aiueo])h(?![aiueo])/g, "$1"); // yuhta → yuta
  s = s.replace(/([aiueo])\1+/g, "$1"); // yuuta → yuta
  s = s.replace(/ji?u/g, "ju"); // yujiuta → yujuta
  return s;
}

export function isYuta(name: string): boolean {
  return /^yu(ju)?ta(kun|chan|san)?$/.test(readingKey(name));
}
