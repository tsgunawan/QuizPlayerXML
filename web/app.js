"use strict";

const $ = id => document.getElementById(id);
const child = (node, tag) => Array.from(node?.children ?? []).find(item => item.localName === tag);
const children = (node, tag) => Array.from(node?.children ?? []).filter(item => item.localName === tag);
const value = (node, tag, fallback = "") => child(node, tag)?.textContent.trim() ?? fallback;
const field = (node, tag) => value(child(node, tag), "text");
const isTrue = text => /^(1|true)$/i.test(text);
const parser = new DOMParser();
const elements = new Set("p br div span b strong i em u s h1 h2 h3 h4 h5 h6 ul ol li dl dt dd blockquote pre code sub sup table thead tbody tfoot tr td th caption hr img".split(" "));
const blocked = new Set("script style iframe object embed link meta svg math template video audio source".split(" "));
const state = { quiz: null, order: [], responses: [], results: null, index: 0, generation: 0 };

function node(tag, text, className) {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  if (className) el.className = className;
  return el;
}

function renderMath(root) {
  if (!window.katex) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const texts = [];
  while (walker.nextNode()) texts.push(walker.currentNode);
  for (const text of texts) {
    const pattern = /\\\(([\s\S]+?)\\\)|\\\[([\s\S]+?)\\\]|\$\$([\s\S]+?)\$\$/g;
    const fragment = document.createDocumentFragment();
    let last = 0;
    for (const match of text.data.matchAll(pattern)) {
      fragment.append(text.data.slice(last, match.index));
      const math = node("span");
      katex.render(match[1] ?? match[2] ?? match[3], math, {
        displayMode: match[1] === undefined, throwOnError: false, trust: false
      });
      fragment.append(math);
      last = match.index + match[0].length;
    }
    if (last) {
      fragment.append(text.data.slice(last));
      text.replaceWith(fragment);
    }
  }
}

function rich(html, assets = new Map()) {
  const fragment = node("div", undefined, "rich");
  const source = parser.parseFromString(html, "text/html").body;
  function copy(parent, entries) {
    for (const item of entries) {
      if (item.nodeType === Node.TEXT_NODE) {
        parent.append(item.data);
        continue;
      }
      if (item.nodeType !== Node.ELEMENT_NODE || blocked.has(item.localName)) continue;
      if (!elements.has(item.localName)) {
        copy(parent, item.childNodes);
        continue;
      }
      const element = node(item.localName);
      if (item.localName === "img") {
        const ref = item.getAttribute("src") || "";
        let resource = ref.startsWith("@@PLUGINFILE@@/") ? decodeAsset(ref.slice(15)) : ref;
        const image = assets.get(resource) ?? resource;
        const alt = item.getAttribute("alt") || "Quiz illustration";
        if (!/^data:image\/(?:png|jpeg|gif|webp);base64,[A-Za-z0-9+/=\s]+$/i.test(image)) {
          parent.append(node("span", "[" + alt + "]"));
          continue;
        }
        element.alt = alt;
        element.src = image;
        const width = Number(item.getAttribute("width"));
        if (width > 0 && width <= 2400) element.width = width;
      }
      for (const attr of ["colspan", "rowspan", "start"]) {
        if (/^\d{1,2}$/.test(item.getAttribute(attr) ?? "")) element.setAttribute(attr, item.getAttribute(attr));
      }
      copy(element, item.childNodes);
      parent.append(element);
    }
  }
  copy(fragment, source.childNodes);
  renderMath(fragment);
  return fragment;
}

function decodeAsset(text) {
  try { return decodeURIComponent(text); } catch { return text; }
}

function readAssets(question) {
  const assets = new Map();
  for (const file of question.querySelectorAll("file")) {
    const name = file.getAttribute("name") ?? "";
    const ext = name.split(".").pop().toLowerCase();
    const mime = {png:"png", jpg:"jpeg", jpeg:"jpeg", gif:"gif", webp:"webp"}[ext];
    if (mime && file.getAttribute("encoding") === "base64") {
      const payload = file.textContent.replace(/\s/g, "");
      const url = "data:image/" + mime + ";base64," + payload;
      assets.set(name, url);
      assets.set(((file.getAttribute("path") || "/") + name).replace(/^\/+/, ""), url);
    }
  }
  return assets;
}

function shuffled(items) {
  items = [...items];
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

function problem(label, message) { return new Error(label + ": " + message); }

function arithmetic(expression) {
  const tokens = expression.match(/(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?|[()+*/%-]/gi) || [];
  if (tokens.join("") !== expression.replace(/\s/g, "") || tokens.length > 180) throw Error("Unsupported formula");
  let next = 0;
  function factor() {
    const token = tokens[next++];
    if (token === "+" || token === "-") return (token === "-" ? -1 : 1) * factor();
    if (token === "(") {
      const result = sum();
      if (tokens[next++] !== ")") throw Error("Unclosed formula");
      return result;
    }
    if (token === undefined || !/^(?:\d|\.\d)/.test(token)) throw Error("Expected a number");
    return Number(token);
  }
  function product() {
    let result = factor();
    while (["*", "/", "%"].includes(tokens[next])) {
      const op = tokens[next++];
      const rhs = factor();
      result = op === "*" ? result * rhs : op === "/" ? result / rhs : result % rhs;
    }
    return result;
  }
  function sum() {
    let result = product();
    while (["+", "-"].includes(tokens[next])) {
      const op = tokens[next++];
      const rhs = product();
      result = op === "+" ? result + rhs : result - rhs;
    }
    return result;
  }
  const result = sum();
  if (next !== tokens.length || !Number.isFinite(result)) throw Error("Invalid formula result");
  return result;
}

function dataset(xml) {
  const series = children(child(xml, "dataset_definitions"), "dataset_definition").map(def => {
    const samples = new Map(children(child(def, "dataset_items"), "dataset_item")
      .map(row => [value(row, "number"), value(row, "value")])
      .filter(([index, entry]) => index && entry && Number.isFinite(Number(entry))));
    return [field(def, "name"), samples];
  });
  const indexes = [...(series[0]?.[1].keys() ?? [])].filter(index => series.every(([, samples]) => samples.has(index)));
  if (!indexes.length) throw Error("No complete calculation dataset");
  const selected = shuffled(indexes)[0];
  const variables = new Map(series.map(([key, samples]) => [key, samples.get(selected)]));
  return (str, wrap = false) => str.replace(/\{([A-Za-z][A-Za-z0-9_]*)\}/g, (token, name) => {
    if (!variables.has(name)) return token;
    return wrap ? "(" + variables.get(name) + ")" : variables.get(name);
  });
}

function interval(answer, tolerance, type = "2") {
  if (type === "1") tolerance *= Math.abs(answer);
  if (type === "3") {
    const delta = 1 + tolerance;
    return [Math.min(answer / delta, answer * delta), Math.max(answer / delta, answer * delta)];
  }
  return [answer - tolerance, answer + tolerance];
}

function answerRule(raw, fraction, feedback, low = 0, high = 0, label = raw) {
  if (!Number.isFinite(fraction) || !Number.isFinite(low) || !Number.isFinite(high)) throw Error("Invalid grading value");
  return {raw, fraction, feedback, low, high, label};
}

function splitEscaped(s, delimiter) {
  const result = [];
  let segment = "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "\\" && i + 1 < s.length && "~#}:".includes(s[i+1])) {
      segment += c + s[++i];
    } else if (c === delimiter) {
      result.push(segment);
      segment = "";
    } else segment += c;
  }
  return [...result, segment];
}

function parseCloze(stem) {
  const blanks = [];
  const marker = "qpclozeblank" + Math.random().toString(36).slice(2) + "X";
  const html = stem.replace(/\{(\d*):([A-Za-z_]+):((?:\\.|[^\\}])*)\}/g,
    (whole, weight, type, body) => {
      type = type.toUpperCase();
      const numerical = ["NUMERICAL", "NM"].includes(type);
      const exact = ["SAC", "MWC", "SHORTANSWER_C"].includes(type);
      const text = exact || ["SHORTANSWER", "SA", "MW"].includes(type);
      const multiple = /^(MULTIRESPONSE(?:_HS?|_S)?|MR(?:HS?|S)?)$/.test(type);
      const choice = /^(MULTICHOICE(?:_[VH]?S?|_[VH])?|MC[VH]?S?)$/.test(type) || multiple;
      if (!numerical && !text && !choice) throw Error("Unsupported Cloze type " + type);
      const unescape = s => s.replace(/\\([~#}:])/g, "$1");
      const answers = splitEscaped(body, "~").map((segment, index) => {
        const [entry, ...feedback] = splitEscaped(segment.trim(), "#");
        const fraction = /^(=|%(-?\d+(?:\.\d+)?)%)/.exec(entry);
        const credit = !fraction ? 0 : fraction[1] === "=" ? 1 : Number(fraction[2]) / 100;
        const label = unescape(entry.slice(fraction?.[0].length ?? 0).trim());
        if (numerical) {
          const [raw, tolerance = "0"] = label.split(":");
          const [low, high] = raw === "*" ? [0,0] : interval(Number(raw), Number(tolerance));
          return answerRule(raw, credit, unescape(feedback.join("#")), low, high, raw);
        }
        return answerRule(choice ? String(index) : label, credit, unescape(feedback.join("#")), 0, 0, label);
      });
      const kind = numerical ? "number" : exact ? "case" : text ? "text" : multiple ? "multiple" : "choice";
      const display = multiple ? "checkbox" : choice && /(_[VH]|MC[VH])/.test(type) ? "radio" : choice ? "select" : "text";
      blanks.push({kind, display, answers, weight: Number(weight || 1), shuffle: choice && type.endsWith("S")});
      return marker + (blanks.length - 1) + "Z";
    });
  if (!blanks.length || blanks.every(blank => blank.weight === 0)) throw Error("No scoreable embedded answers");
  return {html, marker, blanks};
}

function parseQuestion(xml, index) {
  const type = ({match:"matching", multianswer:"cloze", calculatedsimple:"calculated"})[xml.getAttribute("type")] ?? xml.getAttribute("type");
  const title = field(xml, "name") || "Question " + (index + 1);
  const q = {
    type, title, html: field(xml, "questiontext"), assets: readAssets(xml),
    mark: Number(value(xml, "defaultgrade", "1")), shuffle: isTrue(value(xml, "shuffleanswers")),
    feedback: field(xml, "generalfeedback"),
    outcomes: ["incorrect", "partiallycorrect", "correct"].map(type => field(xml, type + "feedback"))
  };
  if (!q.html && type !== "description") throw Error("Question text is missing");
  if (!Number.isFinite(q.mark) || q.mark < 0) throw Error("Invalid mark");
  if (type === "description") return {...q, mark: 0, parts: []};
  if (type === "cloze") {
    const cloze = parseCloze(q.html);
    return {...q, html: cloze.html, marker: cloze.marker, parts: cloze.blanks};
  }
  if (type === "matching") {
    const pairs = children(xml, "subquestion").map(part => [value(part, "text"), field(part, "answer")]);
    const options = [...new Set(pairs.map(([, answer]) => answer).filter(Boolean))];
    const parts = pairs.filter(([prompt]) => prompt).map(([prompt, answer]) => {
      if (!answer) throw Error("Matching entry has no answer");
      return {prompt, kind:"choice", display:"select", shuffle:true, weight:1, answers:options.map((option, i) =>
        answerRule(String(i), option === answer ? 1 : 0, "", 0, 0, option))};
    });
    if (!parts.length) throw Error("No matching pairs");
    return {...q, parts};
  }
  const numbers = ["numerical", "calculated"].includes(type);
  if (!numbers && !["truefalse", "shortanswer", "multichoice"].includes(type)) throw Error("Unsupported type " + type);
  const populate = type === "calculated" ? dataset(xml) : str => str;
  q.html = populate(q.html);
  q.feedback = populate(q.feedback);
  q.outcomes = q.outcomes.map(text => populate(text));
  const kind = numbers ? "number" : type === "shortanswer" ?
    (isTrue(value(xml, "usecase")) ? "case" : "text") :
    type === "multichoice" && !isTrue(value(xml, "single", "true")) ? "multiple" : "choice";
  const display = kind === "multiple" ? "checkbox" : kind === "choice" ? "radio" : "text";
  const answers = children(xml, "answer").map((answer, i) => {
    // Numerical exports may put the value directly under <answer>.
    const label = value(answer, "text", Array.from(answer.childNodes).filter(n => n.nodeType === 3).map(n => n.textContent).join("").trim());
    const fraction = Number(answer.getAttribute("fraction") ?? 0) / 100;
    const feedback = populate(field(answer, "feedback"));
    if (!numbers) return answerRule(display === "text" ? label : String(i), fraction, feedback, 0, 0, label);
    const raw = type === "calculated" && label !== "*" ? arithmetic(populate(label, true)) : label;
    const [low, high] = raw === "*" ? [0,0] : interval(Number(raw), Number(value(answer, "tolerance", "0")), value(answer, "tolerancetype", "2"));
    const decimals = Number(value(answer, "correctanswerlength", "-1"));
    const formatted = type === "calculated" && decimals >= 0 && decimals <= 20
      ? (value(answer, "correctanswerformat", "1") === "2" && decimals > 0
        ? Number(raw).toPrecision(decimals) : Number(raw).toFixed(decimals)) : String(raw);
    return answerRule(String(raw), fraction, feedback, low, high, formatted);
  });
  if (!answers.length) throw Error("No answer key");
  const units = new Map(children(child(xml, "units"), "unit").map(unit =>
    [value(unit, "unit_name"), Number(value(unit, "multiplier", "1"))]));
  return {...q, parts:[{kind, display, answers, units, weight:1, shuffle:type === "multichoice" && q.shuffle}]};
}

function parseQuiz(xmlText, filename) {
  const doc = parser.parseFromString(xmlText, "application/xml");
  if (doc.querySelector("parsererror")) throw Error("The file is not well-formed XML.");
  if (doc.doctype || doc.documentElement.localName !== "quiz") throw Error("Choose a Moodle XML file with a <quiz> root.");
  const bank = [];
  const skipped = [];
  children(doc.documentElement, "question").forEach((question, i) => {
    const type = question.getAttribute("type");
    if (type === "category" || isTrue(value(question, "hidden"))) return;
    try { bank.push(parseQuestion(question, i)); }
    catch (error) { skipped.push(problem(field(question, "name") || "Question " + (i+1), error.message).message); }
  });
  if (!bank.some(question => question.parts.length)) throw Error(skipped[0] || "No automatically marked questions found.");
  return {name:filename.replace(/\.xml$/i,"").replace(/_/g," "), xmlText, bank, skipped};
}

function notify(message = "") {
  $("message").textContent = message;
  $("message").hidden = !message;
}

async function openFile(file) {
  if (!file) return;
  const generation = ++state.generation;
  try {
    if (file.size > 32 * 1024 * 1024) throw Error("This file exceeds the 32 MB limit.");
    const xmlText = await file.text();
    if (generation !== state.generation) return;
    start(parseQuiz(xmlText, file.name), $("shuffle").checked);
  } catch (error) {
    if (generation === state.generation) notify(error.message);
  }
}

function start(quiz, shuffle) {
  state.generation++;
  state.quiz = quiz;
  state.shuffle = shuffle;
  state.order = shuffle ? shuffled(quiz.bank) : [...quiz.bank];
  for (const q of state.order) for (const part of q.parts) {
    part.order = part.shuffle ? shuffled(part.answers) : part.answers;
  }
  state.responses = state.order.map(q => q.parts.map(part => part.kind === "multiple" ? [] : ""));
  state.index = 0;
  state.results = null;
  $("home").hidden = true;
  $("player").hidden = false;
  $("quiz-name").textContent = quiz.name;
  notify(quiz.skipped.length ? "Skipped " + quiz.skipped.length + " question(s). " + quiz.skipped.slice(0,3).join(" · ") : "");
  render();
}

function answered(response) {
  return Array.isArray(response) ? response.length > 0 : Boolean(response.trim());
}

function record(index, answer) {
  if (state.results) return;
  state.responses[state.index][index] = answer;
  renderProgress();
}

function control(part, index, assets) {
  const current = state.responses[state.index][index];
  const locked = Boolean(state.results);
  if (part.display === "text") {
    const input = node("input");
    input.type = "text";
    input.id = "answer-" + index;
    input.autocomplete = "off";
    input.maxLength = 1000;
    input.setAttribute("aria-label", "Answer " + (index + 1));
    if (part.kind === "number") input.inputMode = "decimal";
    input.value = current;
    input.readOnly = locked;
    input.oninput = () => record(index, input.value);
    return input;
  }
  if (part.display === "select") {
    const select = node("select");
    select.setAttribute("aria-label", "Answer " + (index + 1));
    select.append(new Option("Choose an answer", ""));
    for (const answer of part.order) select.append(new Option(parser.parseFromString(answer.label, "text/html").body.textContent, answer.raw));
    select.value = current;
    select.disabled = locked;
    select.onchange = () => record(index, select.value);
    return select;
  }
  const group = node("div");
  for (const answer of part.order) {
    const option = node("label", undefined, "option");
    const input = node("input");
    input.type = part.display;
    input.name = "answer-" + index;
    input.checked = part.kind === "multiple" ? current.includes(answer.raw) : current === answer.raw;
    input.disabled = locked;
    input.onchange = () => {
      const selection = state.responses[state.index][index];
      record(index, part.kind === "multiple" ?
        (input.checked ? [...selection, answer.raw] : selection.filter(x => x !== answer.raw)) : answer.raw);
    };
    option.append(input, rich(answer.label, assets));
    group.append(option);
  }
  return group;
}

function fillCloze(richStem, q) {
  const walker = document.createTreeWalker(richStem, NodeFilter.SHOW_TEXT);
  const texts = [];
  while (walker.nextNode()) texts.push(walker.currentNode);
  for (const text of texts) {
    const matches = [...text.data.matchAll(new RegExp(q.marker + "(\\d+)Z", "g"))];
    if (!matches.length) continue;
    const fragment = document.createDocumentFragment();
    let last = 0;
    for (const match of matches) {
      const index = Number(match[1]);
      const inline = node("span", undefined, "cloze-input");
      inline.append(control(q.parts[index], index, q.assets));
      fragment.append(text.data.slice(last, match.index), inline);
      last = match.index + match[0].length;
    }
    fragment.append(text.data.slice(last));
    text.replaceWith(fragment);
  }
}

function renderProgress() {
  const complete = state.order.filter((q,i) => q.parts.length && state.responses[i].every(answered)).length;
  const scored = state.order.filter(q => q.parts.length).length;
  if (state.results) {
    const {earned, possible} = state.results;
    $("status").textContent = points(earned) + " / " + points(possible) + " marks · " +
      (possible ? points(100 * earned / possible) + "%" : "no graded marks");
  } else $("status").textContent = complete + " of " + scored + " answered";
  $("navigator").querySelectorAll("button").forEach((button, i) => {
    const isDone = state.responses[i].length > 0 && state.responses[i].every(answered);
    const grade = state.results?.scores[i]?.fraction;
    button.classList.toggle("done", isDone);
    button.classList.toggle("correct", grade === 1 && state.responses[i].length > 0);
    button.classList.toggle("incorrect", grade !== undefined && grade < 1 && state.order[i].parts.length > 0);
    button.setAttribute("aria-label", "Question " + (i + 1) + (grade !== undefined && state.order[i].parts.length ?
      (grade === 1 ? ", correct" : grade > 0 ? ", partially correct" : ", incorrect") : isDone ? ", answered" : ""));
  });
}

function points(n) { return Number(n.toFixed(2)).toString(); }

function navigate(index) {
  state.index = index;
  render();
  $("card").scrollIntoView({block:"nearest"});
  $("position").focus({preventScroll:true});
}

function render() {
  const q = state.order[state.index];
  const review = state.results?.scores[state.index];
  $("position").textContent = "Question " + (state.index + 1) + " of " + state.order.length;
  $("position").tabIndex = -1;
  $("points").hidden = !review || !q.parts.length;
  if (review) $("points").textContent = points(review.fraction * q.mark) + " / " + points(q.mark) + " marks";
  const content = rich(q.html, q.assets);
  if (q.marker) fillCloze(content, q);
  $("stem").replaceChildren(content);
  $("answers").replaceChildren();
  if (!q.marker) q.parts.forEach((part, i) => {
    const input = control(part, i, q.assets);
    if (part.display === "radio" || part.display === "checkbox") {
      $("answers").append(input);
    } else {
      const field = node("label", undefined, "field");
      field.append(part.prompt ? rich(part.prompt, q.assets) : node("span", "Your answer"), input);
      $("answers").append(field);
    }
  });
  $("previous").disabled = state.index === 0;
  $("next").disabled = state.index + 1 === state.order.length;
  $("retry").hidden = !review;
  $("submit").hidden = Boolean(review);
  $("feedback").hidden = !review || !q.parts.length;
  if (review && q.parts.length) showFeedback(q, review);
  $("navigator").replaceChildren(...state.order.map((unused, i) => {
    const button = node("button", String(i+1));
    if (i === state.index) button.setAttribute("aria-current","true");
    button.onclick = () => navigate(i);
    return button;
  }));
  renderProgress();
}

function showFeedback(q, result) {
  const outcome = result.fraction === 1 ? 2 : result.fraction > 0 ? 1 : 0;
  const target = $("feedback");
  target.replaceChildren(node("h2", ["Incorrect or unanswered", "Partially correct", "Correct"][outcome]));
  if (q.outcomes[outcome]) target.append(rich(q.outcomes[outcome],q.assets));
  const details = new Set();
  result.parts.forEach((part, i) => part.matches.forEach(j => {
    const answer = q.parts[i].answers[j];
    if (answer?.feedback) details.add(answer.feedback);
  }));
  for (const feedback of details) target.append(rich(feedback,q.assets));
  if (q.feedback && !details.has(q.feedback)) target.append(rich(q.feedback,q.assets));
  if (outcome !== 2) {
    const key = node("ul", undefined, "review-key");
    q.parts.forEach(part => {
      const best = Math.max(...part.answers.map(answer => answer.fraction));
      const correct = part.answers.filter(answer =>
        (part.kind === "multiple" ? answer.fraction > 0 : answer.fraction === best) && answer.raw !== "*");
      if (!correct.length) return;
      const entry = node("li");
      if (part.prompt) entry.append(rich(part.prompt, q.assets));
      entry.append("Expected: ", rich(correct.map(answer => answer.label).join(part.kind === "multiple" ? ", " : " or "),q.assets));
      key.append(entry);
    });
    target.append(key);
  }
}

function normalizeNumber(input, part) {
  const clean = input.trim().replace(/−/g,"-").replace(/\u00a0|\u2009|\u202f/g, " ");
  const match = /^([+-]?(?:\d[\d ,.]*|[.,]\d+)(?:e[+-]?\d+)?)\s*(.*)$/i.exec(clean);
  if (!match) return "";
  let digits = match[1].trim().replace(/\s/g, "");
  if (/^[+-]?\d{1,3}(,\d{3})+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(digits)) digits = digits.replace(/,/g, "");
  else if (!digits.includes(".")) digits = digits.replace(",",".");
  if (!Number.isFinite(Number(digits))) return "";
  if (!match[2]) return digits;
  const multiplier = part.units?.get(match[2]);
  if (!multiplier || !Number.isFinite(multiplier)) return "";
  return String(Number(digits) / multiplier);
}

// A star matches any run of characters. A backslash-escaped star is literal.
function wildcard(pattern, input) {
  const source = pattern.split(/(\\\*|\*)/).map(token =>
    token === "*" ? "[\\s\\S]*" : token === "\\*" ? "\\*" : token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("");
  return new RegExp("^" + source + "$", "u").test(input);
}

function matches(kind, answer, input) {
  if (kind === "multiple") return input.includes(answer.raw);
  if (kind === "choice") return input === answer.raw;
  if (kind === "text") return wildcard(answer.raw.toLowerCase(), input.toLowerCase());
  if (kind === "case") return wildcard(answer.raw, input);
  if (answer.raw === "*") return true;
  const value = Number(input);
  const slack = Math.max(Math.abs(answer.low), Math.abs(answer.high), Math.abs(value)) * 8 * Number.EPSILON;
  return value >= answer.low - slack && value <= answer.high + slack;
}

// Single-answer parts take the first matching answer. Multiple-answer parts add every selected fraction.
function gradePart(part, response) {
  const input = part.kind === "number" ? normalizeNumber(response, part) : Array.isArray(response) ? response : response.trim();
  let credit = 0;
  const hits = [];
  if (input.length) for (const [i, answer] of part.answers.entries()) {
    if (!matches(part.kind, answer, input)) continue;
    hits.push(i);
    credit += answer.fraction;
    if (part.kind !== "multiple") break;
  }
  // Like Moodle, treat 3 × 33.33333% as full credit.
  if (credit > 0.999999) credit = 1;
  return {credit: Math.max(0, credit), matches: hits, weight: part.weight};
}

function submit() {
  if (state.results) return;
  const remaining = state.responses.filter(parts => parts.some(r => !answered(r))).length;
  if (remaining && !window.confirm(remaining + " question(s) have unanswered parts. Submit now?")) return;
  let earned = 0, possible = 0;
  const scores = state.order.map((q, i) => {
    const parts = q.parts.map((part, j) => gradePart(part, state.responses[i][j]));
    const weight = parts.reduce((sum, part) => sum + part.weight, 0);
    const fraction = weight ? parts.reduce((sum, part) => sum + part.weight * part.credit, 0) / weight : 0;
    possible += q.mark;
    earned += fraction * q.mark;
    return {fraction, parts};
  });
  state.results = {earned, possible, scores};
  navigate(0);
}

$("file").onchange = event => openFile(event.target.files[0]);
$("previous").onclick = () => navigate(state.index - 1);
$("next").onclick = () => navigate(state.index + 1);
$("submit").onclick = submit;
$("new").onclick = () => {
  if (!state.results && state.responses.some(parts => parts.some(answered)) && !window.confirm("Leave this quiz attempt?")) return;
  state.generation++;
  $("home").hidden = false;
  $("player").hidden = true;
  $("file").value = "";
  $("file").focus();
  notify();
};
$("retry").onclick = () => {
  try { start(parseQuiz(state.quiz.xmlText, state.quiz.name), state.shuffle); }
  catch (error) { notify(error.message); }
};
for (const type of ["dragover","dragleave","drop"]) $("drop").addEventListener(type,event => {
  event.preventDefault();
  $("drop").classList.toggle("active",type === "dragover");
  if (type === "drop") openFile(event.dataTransfer.files[0]);
});
