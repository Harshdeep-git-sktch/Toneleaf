# Toneleaf

**Multilingual feedback analyzer · Harshdeep Singh · BCA AI & ML, Lovely Professional University**

[Try the live analyzer](https://toneleaf-feedback.appreciativebeaver6.chatgpt.site) · [English sample](public/sample-feedback.csv) · [Hindi and Hinglish sample](public/multilingual.csv) · [Worked notebook](Toneleaf.ipynb)

Toneleaf helps someone reading a large pile of feedback find praise, recurring complaints and comments that need human review. It classifies messages in the browser and provides an optional private account for saving reports.

## Try it in two minutes

1. Enter “Delivery bahut kharab hai”, “मुझे यह फोन बहुत पसंद आया।” or “When does the shop open?” Select **Analyze sentiment**. Click a result for all three scores and influential features.
2. Select **Upload CSV** and choose a file. Check the feedback column and header setting. The app can choose a language for each row or use your selection for all rows.
3. Switch between the donut and bar charts. Filter negative messages, search for a word and export the matching rows. The export includes every matching page.
4. Choose **Ask Toneleaf** and ask “What are the top complaints?” or “Which results have low confidence?” The assistant uses the full active dataset, including messages hidden by table filters.
5. Select **Log in**, then **Create an account**. Choose a username and a unique passphrase of at least 15 characters. After analyzing your own messages, choose **Save analysis** and name the report. Log out, then log back in and select **History** to reopen it. Saving is optional.
6. Open **Model report** to compare the classifiers and see common errors.

### Input limits

Use a UTF-8 CSV or TSV with at most 5,000 messages, 100 columns, 2 MB and 2,000 characters per message. Comma, semicolon and tab delimiters are supported. Quote fields containing delimiters, quotes or line breaks. Blank lines are ignored. The app reports skipped records such as empty feedback, unsupported words and inconsistent column counts. The export escapes leading spreadsheet formula symbols and excludes unrelated columns.

## Run the complete project locally

Install Node.js 24 LTS and Python 3.12 or 3.13. Extract the ZIP or clone this repository, open the project folder in VS Code and run the following command. No API keys or paid services are needed.

```powershell
python run.py
```

Open [localhost](http://127.0.0.1:8000) and use Ctrl+C to stop. The launcher prepares the source download and starts the Node server. You can also run `node run.mjs` directly. The app uses Node's built-in SQLite and saves data in toneleaf.sqlite, excluded from version control. Local accounts and hosted accounts are separate. The portable version and the hosted version share the same frontend, model files, database schema and account logic. The hosted version uses a Cloudflare D1 binding instead of a local SQLite file.

### Automated checks

```powershell
node --test tests/test.mjs tests/plus.mjs
```

These checks cover the two CSVs, three languages, 42 Python reference predictions, quoted records, invalid files, a 5,000-row file, spreadsheet export, the assistant, encrypted storage, database restart, wrong passwords, account isolation, deleting reports and removing accounts. Temporary test databases are separate from the application database.

## Measured results

| Held-out data | Correct | Accuracy | Macro F1 |
| --- | ---: | ---: | ---: |
| English | 2,044 / 2,565 | 79.7% | 74.1% |
| Hindi | 567 / 765 | 74.1% | 67.7% |
| Hinglish | 399 / 631 | 63.2% | 62.4% |

Each test used the known language. Real-world performance also depends on language detection. Classification accuracy is the fraction of correct predictions. Macro F1 averages each class's F1 score equally, which helps when one sentiment dominates.

| Validation comparison | Accuracy | Macro F1 |
| --- | ---: | ---: |
| English · Logistic Regression | 80.9% | 76.4% |
| English · Multinomial Naive Bayes | 80.3% | 75.2% |
| Hindi and Hinglish · Logistic Regression | 66.4% | 62.2% |
| Hindi and Hinglish · Multinomial Naive Bayes | 67.5% | 61.0% |

Both comparisons selected Logistic Regression on validation macro F1. Each winning classifier was refitted on training plus validation examples, then evaluated on held-out text. Results come from one split. The small differences may change on another split.

### How it works

- Python and Pandas read the datasets, clean messages and remove exact normalized duplicates and conflicting labels. The English data had 17,098 cleaned examples, with 11,968 for training and 2,565 each for validation and testing. The second model used 7,168 cleaned Hindi and Hinglish examples, with 4,617 for training, 1,155 for validation and 1,396 for testing. Hindi retains the source split after cleaning. Hinglish uses a stratified 20% holdout. Seed 42 makes the splits repeatable.
- English preprocessing marks negations. The second model keeps Devanagari and Latin words, normalizes Unicode and maps common spellings such as “achha” to “अच्छा”. Auto-detection uses script and Roman Hindi words. The language selector lets you correct it.
- TF-IDF converts words and word pairs into features. Features seen in only one training document are dropped. The vocabulary is learned without the test set. The browser uses exported coefficients, IDF values and class intercepts for prediction. Confidence is an estimate. Neutral is a learned class.
- The assistant uses another TF-IDF and Logistic Regression classifier trained on 111 original questions spanning 10 intents. It identifies the question type, calculates answers from your selected data and uses keyword matching for topic counts. It answers in English, recognizes a few Hindi and Hinglish questions and cannot provide general chat. The sentiment scores above do not measure chatbot quality.

### Limitations

- Airline tweets account for most English examples and every English neutral label. Only 258 of 436 neutral English examples were identified correctly. Hindi is drawn from product reviews and Hinglish from entertainment comments. New slang, mixed feelings, unusual transliterations and sarcasm can cause mistakes.
- Test scores include four English and two Hinglish examples with no learned features. The website skips unrecognized messages. Similar phrases and authors may recur across splits. The 36 demo messages test the interface and are separate from model evaluation.
- Review sensitive decisions yourself. This is an educational application. Avoid uploading confidential data. It has not undergone an independent security review.

## Accounts and privacy

Analysis and chat run locally in the browser. Guests can use them without an account. Saving sends an encrypted report title and a compressed, encrypted copy of the analyzed text and results to the database. Reopening a report re-scores the saved text using current models. Original CSV files, extra columns, skipped rows and chat transcripts are excluded.

The account system uses a random salt and PBKDF2-HMAC-SHA512 with 600,000 iterations to derive a login proof and a separate AES-GCM key. The server stores a hash of the proof, the salt, username, timestamps and encrypted report data. The reusable proof is sensitive. The deployed app uses HTTPS and keeps the proof and decryption key in tab memory. It checks ownership for each read, list, save and delete. Never expose the local development server to the internet.

A reload or logout clears the tab. Saved reports remain until deleted or account removal. A maximum of 50 reports and 12 MB of encoded payloads per account applies, with a 1.8 MB encoded limit per report. Split large files before saving. **There is no password recovery.** Keep a separate export of work you need to retain.

## Reproduce the models

The trained model files are included. Training is optional. These commands require internet access for the first downloads. Run them from the project root.

```powershell
python -m pip install -r requirements.txt
python ml/train.py
python ml/multilingual.py
python ml/chat.py
python -m pip install matplotlib jupyter
python -m jupyter notebook Toneleaf.ipynb
```

If Kaggle requests authentication, download the archive yourself and save it as raw/airline.zip. The scripts cache source data under raw. Exact dataset hashes are in public/report.json and public/indic-report.json. Small numerical differences are possible across platforms. Run the tests after any changes.

## Source map

| Files | Purpose |
| --- | --- |
| ml, Toneleaf.ipynb | Model training, comparisons and evaluated examples |
| app/screen.html, public/style.css, public/app.mjs | Dashboard, visualizations, reports and controls |
| public/engine.mjs, public/indic.mjs | Prediction, CSV parsing and export |
| public/chat.mjs, public/assistant.json | Intent classification and data-grounded replies |
| public/account.mjs, public/crypto.mjs | Registration, login, encryption and history |
| lib/vault.mjs, lib/local.mjs, drizzle | Owner-checked API, local SQLite adapter and schema changes |
| app/api/vault/route.ts, db/schema.ts | Hosted D1 endpoint and database schema |
| run.py, run.mjs, bundle.py | Local launcher and portable source archive |
| tests | Repeatable checks and Python reference probabilities |

## Data credits

- [Twitter US Airline Sentiment](https://www.kaggle.com/datasets/crowdflower/twitter-airline-sentiment) by CrowdFlower / Figure Eight, [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/).
- [Sentiment Labelled Sentences](https://doi.org/10.24432/C57604) by D. Kotzias, UCI, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Related paper by D. Kotzias, M. Denil, N. de Freitas and P. Smyth, *From Group to Individual Labels Using Deep Features*, KDD 2015.
- [Hindi sentiment analysis corpus from Amazon reviews](https://github.com/Udrasht/Hindi-Sentiment-Analysis-Corpus-from-Amazon-Reviews) by Udrasht and contributors. The training code uses Hindi titles, text and labels. Check the source for reuse conditions before using those data in other projects.
- [Hinglish YouTube Comments Sentiment Dataset](https://huggingface.co/datasets/shae2977/hinglish-youtube-sentiments-dataset) by shae2977, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- Original datasets are excluded. Training scripts perform cleaning, feature extraction and model fitting. The English model and its evaluation materials retain [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/) attribution for educational, noncommercial use. Source data retain their respective terms.
- Inter by the Inter Project Authors is bundled under the [SIL Open Font License](public/assets/inter-license.txt).
