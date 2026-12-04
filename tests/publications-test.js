const assert = require("assert/strict")
const http = require("http")

function get(path) {
  return new Promise((resolve, reject) => {
    const req = http.get(`http://127.0.0.1:4000${path}`, res => {
      if (res.statusCode !== 200) {
        res.resume()
        reject(new Error(`${path}: HTTP ${res.statusCode}`))
        return
      }
      res.setEncoding("utf8")
      let body = ""
      res.on("data", chunk => { body += chunk })
      res.on("end", () => resolve(body))
      res.on("error", reject)
    })
    req.setTimeout(5000, () => req.destroy(new Error(`${path}: timed out`)))
    req.on("error", reject)
  })
}

function unescapeHtml(text) {
  const entities = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'" }
  return text.replace(/&(?:amp|lt|gt|quot);|&#39;/g, entity => entities[entity])
}

async function main() {
  const [cv, page] = await Promise.all([get("/cv"), get("/bib")])
  for (const body of [cv, page]) {
    assert(!/\{[{%]\s*(?:pub\.|site\.|include\b)/.test(body), "Unrendered Liquid")
  }

  const [working, published] = cv.split("<!-- Publications -->")
  const rows = published.match(/<tr>[\s\S]*?<\/tr>/g)
  const cases = [
    ["Boomerang:", "UIST"],
    ["Crowd Guilds:", "CSCW"],
    ["Did It Have To End This Way?", "CSCW"],
    ["Parallel Worlds:", "CSCW"],
    ["My Team Will Go On:", "CSCW"],
    ["Can Online Juries Make Consistent, Repeatable Decisions?", "CHI"],
    ["Are Deepfakes Concerning?", "CHI"],
    ["A framework for quantifying individual and collective common sense", "PNAS"],
    ["Insights into the accuracy of social scientists", "Nature Human Behaviour"],
    ["COVID-19 non-pharmaceutical interventions", "Scientific Data"],
    ["Beyond playing 20 questions with nature:", "Behavioral and Brain Sciences"],
    ["Designing A Constitution", "Collective Intelligence Conference, Brooklyn, NY, USA"],
    ["Empirica:", "Behavior Research Methods"],
    ["Automated Induction of General Grammars", "Design Computing and Cognition"]
  ]
  for (const [title, venue] of cases) {
    const row = rows.find(row => row.includes(title))
    assert(row?.includes(`<strong>${venue}</strong>`), `${title}: expected ${venue}`)
  }
  console.log("PASS: short venues and full-name fallbacks on the CV")

  const title = "LLMs Show No Signs Of Individuated Metacognition"
  assert(!working.includes(title) && published.includes(title))
  const paper = rows.find(row => row.includes(title))
  assert(paper.includes("<strong>NeurIPS</strong>"))
  assert(!paper.includes("Accepted"))
  assert(paper.includes("https://doi.org/10.48550/arXiv.2605.24299"))
  assert(!paper.includes("https://arxiv.org/abs/2605.24299"))
  assert(cv.includes('>orcid.org/0000-0002-6395-7833</a>'))
  assert(!cv.includes("ORCiD:"))

  const pre = page.match(/<pre\b([^>]*)>([\s\S]*?)<\/pre>/)
  assert(pre, "Bibliography must use a preformatted block")
  assert(pre[1].includes("white-space: pre-wrap"))
  assert(!page.includes("/publications.bib"))
  assert(!page.includes("<h1") && !page.includes("<header"), "Keep the original standalone bibliography")
  const bib = unescapeHtml(pre[2]).trim()
  const entries = bib.trim().split(/\n\n+/)
  assert(entries.length > 1)
  for (const entry of entries) {
    const lines = entry.split("\n")
    assert(/^@\w+\{[^\n]+,$/.test(lines[0]), "Entry starts on its own line")
    assert.equal(lines.at(-1), "}", "Entry closes on its own line")
    for (const field of lines.slice(1, -1)) {
      assert(/^  \w+=\{.*\},$/.test(field), `Field must occupy one line: ${field}`)
    }
  }
  const publications = entries.map(entry => ({
    title: entry.match(/^  title=\{(.*)\},$/m)[1],
    type: entry.match(/^@(\w+)\{/)[1],
    year: Number(entry.match(/^  year=\{(\d+)\},$/m)[1]),
    month: Number(entry.match(/^  month=\{(\d+)\},$/m)?.[1] ?? 13)
  }))
  const expected = [...publications].sort((a, b) => b.year - a.year || b.month - a.month)
  assert.deepEqual(publications, expected, "BibTeX: descending year/month, blank month first")

  // A CV section runs from its marker comment to the next one.
  const cvSection = marker => cv.split(`<!-- ${marker} -->`)[1].split("<!-- ")[0]
  const sections = [
    [cvSection("Patents"), pub => pub.type === "patent"],
    [cvSection("Working papers"), pub => pub.type === "unpublished"],
    [cvSection("Publications"), pub => pub.type !== "patent" && pub.type !== "unpublished"]
  ]
  for (const [section, includes] of sections) {
    const expectedTitles = expected.filter(includes).map(pub => pub.title)
    const renderedTitles = (section.match(/<tr>[\s\S]*?<\/tr>/g) ?? [])
      .filter(row => row.includes('<strong class="">'))
      .map(row => expectedTitles.find(title => unescapeHtml(row).includes(title)))
    assert.deepEqual(renderedTitles, expectedTitles, "CV: descending year/month, blank month first")
  }
  assert(published.indexOf(title) < published.indexOf("The Task Space:"))
  console.log("PASS: numeric year/month ordering with blank months first in CV and BibTeX")

  const correctedTitles = [
    ["10.1038/s41562-022-01517-1", "Insights into the accuracy of social scientists’ forecasts of societal change"],
    ["10.48550/arXiv.2509.10956", "Beyond the Personal Assistant: How Expectations for Enterprise AI in Teamwork Diverged as Generative AI Took Shape, 2023-2025"]
  ]
  for (const [doi, correctedTitle] of correctedTitles) {
    const entry = entries.find(entry => entry.includes(`doi={${doi}}`))
    assert(entry?.includes(`title={${correctedTitle}}`), `Corrected title for ${doi}`)
    assert(unescapeHtml(cv).includes(correctedTitle))
  }
  const repairedLinks = [
    ["Fair Work: Crowd Work Minimum Wage with One Line of Code", "https://ojs.aaai.org/index.php/HCOMP/article/view/5283"],
    ["A formal approach for the interpretation of cultural content(s): evolution of a Korean traditional pattern, Bosangwhamun", "https://oro.open.ac.uk/37881/"]
  ]
  for (const [paperTitle, url] of repairedLinks) {
    const row = rows.find(row => unescapeHtml(row).includes(paperTitle))
    assert(row?.includes(`href="${url}"`), `Repaired link for ${paperTitle}`)
    const entry = entries.find(entry => entry.includes(`title={${paperTitle}}`))
    assert(entry?.includes(`url={${url}}`))
  }
  console.log("PASS: audited title corrections and repaired links in CV and BibTeX")

  const patentUrl = "https://patents.google.com/patent/US11899669B2/en"
  const patentSection = cv.split("<!-- Patents -->")[1].split("<!-- Working papers -->")[0]
  assert(patentSection.includes(`<a href="${patentUrl}">US11899669B2</a>`))
  const patentText = unescapeHtml(patentSection.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ")
  assert(patentText.includes("USPTO , 2024, US11899669B2"))
  assert(!patentSection.includes("doi.org/US11899669B2"))
  const patentEntry = entries.find(entry => entry.startsWith("@patent{"))
  assert(patentEntry.includes("number={US11899669B2}"))
  assert(patentEntry.includes(`url={${patentUrl}}`))
  assert(patentEntry.includes("publisher={United States Patent and Trademark Office}"))
  assert(!patentEntry.includes("publisher={US Patent"))
  console.log("PASS: linked patent number on CV and structured number in BibTeX")

  const metacognition = entries.find(entry => entry.includes(title))
  for (const field of [
    "journal={Conference on Neural Information Processing Systems}",
    "year={2026}", "month={12}", "doi={10.48550/arXiv.2605.24299}"
  ]) assert(metacognition.includes(field), `Missing ${field}`)
  assert(!metacognition.includes("url={"))
  assert(!bib.includes("day={") && !bib.includes("note={Accepted}"))
  assert(bib.includes("journal={CHI Conference on Human Factors in Computing Systems}"))
  assert(bib.includes("journal={Proceedings of the ACM on Human-Computer Interaction}"))
  assert(!/\b(?:booktitle|journal)=\{(?:CHI|CSCW|NeurIPS)\}/.test(bib))
  console.log("PASS: standalone BibTeX, full venues, line breaks, original DOI, year/month and ORCID text")
}

main().catch(error => {
  console.error(`FAIL: ${error.message}`)
  process.exitCode = 1
})
