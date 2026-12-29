// ABOUTME: Tests for reading data tables as rows of cells and checking a quoted run of cells against them.
// ABOUTME: A quote may join neighbouring cells of one row only; text from different rows never passes.
import { describe, expect, it } from "vitest";
import { evaluateRowQuote, findRows, tablesOf } from "../../src/sources/table-rows";

const html = `<h1>Census</h1><table><thead><tr><th>Name</th><th>Population<br>2010</th><th>Population<br>2021</th></tr></thead>
<tbody><tr><td><a href="#">Westfield</a></td><td>4,120</td><td>3,870</td></tr>
<tr><td>Eastfield</td><td>9,001</td><td>9,950</td></tr>
<tr style="display:none"><td>Hidden</td><td>1</td><td>2</td></tr>
<tr><td>Only one cell</td></tr></tbody></table>`;
const tables = tablesOf(html);

describe("tablesOf", () => {
  it("reads visible rows of two or more cells, with the header row kept apart", () => {
    expect(tables).toEqual([{ header: ["Name", "Population 2010", "Population 2021"], rows: [["Westfield", "4,120", "3,870"], ["Eastfield", "9,001", "9,950"]] }]);
  });
  it("reads tables inside tables separately and survives unclosed tags", () => {
    const nested = tablesOf("<table><tr><td>a<table><tr><td>x<td>y</table><td>b<tr><td>c<td>d</table>");
    expect(nested.flatMap((t) => t.rows)).toContainEqual(["x", "y"]);
    expect(nested.flatMap((t) => t.rows)).toContainEqual(["c", "d"]);
  });
  it("ignores scripts", () => {
    expect(tablesOf("<table><tr><td>a<script>evil()</script></td><td>b</td></tr></table>")[0].rows).toEqual([["a", "b"]]);
  });
});

describe("evaluateRowQuote", () => {
  it("accepts a run of neighbouring whole cells", () => {
    expect(evaluateRowQuote(tables, "Westfield | 4,120 | 3,870")).toEqual({ result: "matched", header: ["Name", "Population 2010", "Population 2021"] });
  });
  it.each(["Westfield | 3,870", "Westfield | 4,120 | 9,950", "Westfield | 4,12", "Westfield", "", "Hidden | 1 | 2"])("refuses %s", (q) => {
    expect(evaluateRowQuote(tables, q).result).toBe("quote_not_found");
  });
});

describe("findRows", () => {
  const claim = { title: "Westfield, Exampleshire", sentence: "As of 2010, the town had a population of 4,120.", due: "2010-12-31", plan: false };
  it("puts the row that names the subject first", () => {
    expect(findRows(claim, tables)[0]).toEqual({ header: ["Name", "Population 2010", "Population 2021"], row: ["Westfield", "4,120", "3,870"] });
  });
  it("finds a dated row on the subject's own page", () => {
    const own = tablesOf("<table><tr><th>Census</th><th>Population</th></tr><tr><td>2010</td><td>4,120</td></tr><tr><td>2021</td><td>3,870</td></tr></table>");
    expect(findRows(claim, own, 1)[0].row).toEqual(["2021", "3,870"]);
  });
  it("returns nothing when no row is about the claim", () => {
    expect(findRows(claim, tablesOf("<table><tr><td>Opening hours</td><td>9 to 5</td></tr></table>"))).toEqual([]);
  });
});
