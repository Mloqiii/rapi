# Rapi

**[Open the live app](https://mloqiii.github.io/rapi/)**

Drop in a messy CSV or Excel file. Rapi cleans it, builds a dashboard, explains it in plain English and suggests what to do next. The name is Malay for "neat".

Your file never leaves your device. Everything runs in the browser, with no server, account or API key.

## What it does
1. **Cleaning:** fixes duplicates, blank rows, title lines, total rows, stray spaces, mixed dates, currency text, inconsistent names and typos. Every rule shows its count with before and after examples, and can be switched off. You can download the cleaned file and a log of every change
2. **Dashboard:** picks key figures and charts to suit the columns, with filters that update everything
3. **Summary:** what the data is, the main findings, what each chart shows and what to be careful about
4. **Business plan:** prioritised actions with the reason, how to measure success, timeframe, risk and assumption. The whole report downloads as a PDF

Press **Try a sample** to see it on invented shop orders with these problems built in.

## How it avoids misleading people
- **It asks instead of guessing.** 03/04/2024 is read using the other dates in the column. If nothing settles it, the app says so and lets you choose
- **It never adds different currencies together.** Totals use the most common one, and the rest are listed
- **It flags unusual numbers but does not delete them.** In the sample, two mistyped orders raise the total by 15%, and the app says so
- **It ignores noise.** A change or gap is reported only when it is larger than chance would normally explain
- **It does not compare unfinished months** with full ones, and compares with a year earlier when there is enough history
- **It invents nothing.** Blanks stay blank, and every figure in the plan comes from the file. Timeframes and priorities are general suggestions and rules of thumb

The text comes from tested rules, so the same file always gives the same answer.

## How it works
| File | Job |
|---|---|
| `src/parse.js` | Reads the file, encoding and separator |
| `src/values.js` | Reads one number, currency or date |
| `src/clean.js` | The cleaning rules, change log and export |
| `src/analyse.js` | Works out what each column is for and does the maths |
| `src/words.js` | Turns the numbers into findings and actions |
| `src/pdf.js` | Writes the report as a PDF, without using a printer |
| `src/worker.js` | Runs all of the above in the background so the page stays responsive |
| `src/main.js`, `src/charts.js` | The interface and charts |

Each column is stored as its distinct values plus a number per row. Cleaning "Kuala Lumpur" once fixes every row that has it, which is what makes large files quick.

## Limits
Measured in desktop Chromium on one laptop. Phones have less memory and will manage less.

| File | Time to finished dashboard |
|---|---|
| CSV, 100,000 rows, 8 MB | 2 seconds |
| Excel, 500,000 rows, 21 MB | 6 seconds |
| Excel, 900,000 rows, 37 MB | 36 seconds |
| CSV, 1,000,000 rows, 74 MB | 9 to 13 seconds |
| CSV, 1,000,000 rows, 178 MB | 11 seconds |

- The most it accepts is 1,000,000 rows, 300 columns, 200 MB of CSV or 40 MB of Excel
- It reads one table at a time. It does not join files, and older `.xls` files need saving as `.xlsx`
- Merged Excel cells are not filled down
- Column meaning is worked out from names and values, mostly in English with some Malay. An unusual name may be read wrongly, so you can change the main figure and whether higher is better
- The plan shows where to look. It cannot know causes, costs or competitors that are not in the file

## Run it
Needs Node 22 or later.
```bash
npm install
npm run dev      # opens a local address
npm test
npm run build    # writes dist/
```

Built with [Papa Parse](https://www.papaparse.com), [read-excel-file](https://www.npmjs.com/package/read-excel-file), [pdf-lib](https://pdf-lib.js.org) and the [Gabarito](https://fonts.google.com/specimen/Gabarito) and [Figtree](https://fonts.google.com/specimen/Figtree) typefaces.

**Muhammad Luqman** · [LinkedIn](https://linkedin.com/in/luqman-rose)
