# Stage 16W — SheetJS Fixture Expectation Correction

The Stage 16V CI run reached all three spreadsheet test cases: API surface passed, report export round-trip passed, and the upload fixture failed because its expected boolean values did not match the configured `raw: false` parsing result. The parser returned the literal text values `"FALSE"` and `"TRUE"` for those fixture cells.

Updated the fixture expectations to match the actual behavior of the current parser options. This preserves the explicit raw:false behavior under test rather than changing application code or normalizing values in the test.

Correction commit: `818835b850af31703645304367763c7ea6931364`.

Next gate: CI must pass the full suite, build, lockfile artifact and audit artifact. No production data or runtime application code changed.
