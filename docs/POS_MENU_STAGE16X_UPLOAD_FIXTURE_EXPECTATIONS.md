# Stage 16X — Upload Fixture Boolean Text Expectations

The Stage 16W CI run passed the SheetJS API surface test and report export round-trip test. The upload parsing test showed the actual result for boolean-looking text cells is `"FALSE"` and `"TRUE"` under the exact current `raw: false` import options. Its expected values were still booleans due to an incomplete fixture correction.

Updated the expected upload values to those literal strings in commit `8f87c1b1ebb3cfa2b990f2bf1d6b16ca11937f6a`. This documents the parser's actual behavior; no app code was changed.

The next full CI run remains the acceptance gate. No production workbook or data was used.
