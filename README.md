# QuizPlayerXML

QuizPlayerXML opens Moodle XML question banks for local practice on Windows and Linux. It runs in your desktop browser, grades a submitted attempt, and shows feedback. The executable includes the interface, equation renderer, and fonts, so you can use it offline.

Author: Prof. Dr. Teddy Surya Gunawan. See [citation metadata](CITATION.cff).

![QuizPlayerXML reviewing the sample quiz with a score of 4 out of 4, a rendered equation, and feedback on the selected answer](docs/practice-quiz.png)

## Build and run

1. Install a current stable Rust toolchain. For Windows MSVC builds, install the Visual C++ build tools and Windows SDK. On Linux, install a C linker, such as the one provided by Ubuntu's `build-essential` package. [Install Rust](https://rustup.rs/)
2. Download or clone this repository and open a terminal at its root.
3. Run:

   ```sh
   cargo run --release --locked
   ```

   This builds the player and opens it in your default browser. For a standalone executable, run `cargo build --release --locked` and use `target/release/QuizPlayerXML.exe` on Windows or `target/release/QuizPlayerXML` on Linux. Pass `--no-open` to the executable to print the local URL without launching a browser.

## Take a quiz

1. Set **Shuffle question order** before opening a quiz.
2. Click **Choose XML file** or drop your Moodle XML file onto the page. Try the included [Practice Quiz](samples/PracticeQuiz.xml), which has multiple-choice, numerical, and short-answer questions and is worth 4 marks.
3. Answer the questions, select **Submit quiz**, and review your marks and feedback. Select **Retry quiz** to start another attempt.
4. Press Ctrl+C in the terminal or close the console to stop the player.

The browser reads and grades the selected file on your computer. The server listens only on loopback, and attempts are held in memory for the session.

## Moodle XML support

The player handles single- and multiple-answer choice questions, true/false, short answers with wildcards, numerical tolerances, matching with partial credit, weighted Cloze blanks, and calculated questions with supplied datasets and basic arithmetic. It displays description entries, supported embedded images, and LaTeX equations. The import reports unsupported or invalid questions. Scores use the marks and answer fractions in the XML.

## Licence

Copyright © 2026 Prof. Dr. Teddy Surya Gunawan.

QuizPlayerXML and its original sample are licensed under the [GNU General Public License](LICENSE), version 3 or, at your option, any later version (`GPL-3.0-or-later`). The bundled KaTeX files and fonts retain their [MIT licence](web/katex/LICENSE).
