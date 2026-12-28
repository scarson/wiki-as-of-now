// ABOUTME: Tests for reading Japanese place names from kana into the Latin spellings articles use.
// ABOUTME: Covers small kana, long vowels, doubled consonants and the m/n choice before b and p.
import { describe, expect, it } from "vitest";
import { latinSpellings } from "../../src/sources/kana";

describe("latinSpellings", () => {
  it.each([
    ["ｼﾗｵｲ", "shiraoi"],
    ["ｻｯﾎﾟﾛ", "sapporo"],
    ["ｵｵﾀ", "ota"],
    ["ﾄｳｷｮｳ", "tokyo"],
    ["ﾎｯｶｲﾄﾞｳ", "hokkaido"],
    ["ﾁｭｳｵｳ", "chuo"],
    ["ﾊｯﾁｮｳ", "hatcho"],
    ["ﾀﾝﾊﾞ", "tamba"],
    ["ﾀﾝﾊﾞ", "tanba"],
    ["ｲﾉｳｴ", "inoue"],
    ["フヅキ", "fuzuki"],
    ["ニイガタ", "niigata"],
  ])("%s can be written %s", (kana, latin) => expect(latinSpellings(kana)).toContain(latin));
  it("gives nothing for text that is not kana", () => expect(latinSpellings("札幌")).toEqual([]));
});
