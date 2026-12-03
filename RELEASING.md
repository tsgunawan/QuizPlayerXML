# Publish QuizPlayerXML and archive it on Zenodo

## Prepare the files

1. Confirm that the release includes the [GNU GPL v3 licence text](LICENSE), the `GPL-3.0-or-later` notice in the README, and the bundled [KaTeX licence](web/katex/LICENSE).
2. From this directory, run `cargo fmt --check`, `cargo build --release --locked`, and `node --check web/app.js`. Open `samples/PracticeQuiz.xml` in the built player and submit an attempt.
3. Check the creator details in [CITATION.cff](CITATION.cff). For later releases, update the software version in `Cargo.toml` and `CITATION.cff`, run `cargo generate-lockfile`, and commit those files with the updated `Cargo.lock` before creating the release. [Zenodo software metadata guide](https://help.zenodo.org/docs/github/describe-software/)

## Upload to GitHub

Create an empty public repository named `QuizPlayerXML`. Open PowerShell in the prepared `github/` folder. Replace `YOUR-USERNAME` with your GitHub username or organisation and run:

```powershell
git init -b main
git add --all
git status --short
git commit -m "Prepare QuizPlayerXML v1.0.0"
git remote add origin https://github.com/YOUR-USERNAME/QuizPlayerXML.git
git push -u origin main
```

Check that GitHub shows `README.md`, `Cargo.toml`, `src/`, `web/`, and `samples/` at the repository root. [Create a GitHub repository](https://docs.github.com/en/repositories/creating-and-managing-repositories/creating-a-new-repository)

## Enable Zenodo before publishing the release

1. Sign in to Zenodo and link your GitHub account. In Zenodo's profile menu, open **GitHub**, click **Sync now**, and enable the `QuizPlayerXML` repository. [Enable a repository in Zenodo](https://help.zenodo.org/docs/github/enable-repository/)
2. On GitHub, open **Releases** and create a release. Create the tag `v1.0.0` targeting the prepared commit on `main`, name the release **QuizPlayerXML v1.0.0**, and publish it. The Cargo version in this folder is already `1.0.0`. [Manage GitHub releases](https://docs.github.com/en/repositories/releasing-projects-on-github/managing-releases-in-a-repository)
3. Once Zenodo processes the release, open its DOI record and check the version, creator, `GPL-3.0-or-later` licence, and source archive. Use the version DOI to cite a specific release. Each later published release gets its own version DOI. Commits on their own leave the archive unchanged. [Archive a release](https://help.zenodo.org/docs/vcs/archive-software/vcs-upload/) · [DOI versioning](https://help.zenodo.org/docs/deposit/manage-versions/)
