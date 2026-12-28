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

const text = html => html.split(/<[^>]+>/).join("").replace(/\s+/g, " ").trim()

async function main() {
  const home = await get("/")
  const cssPath = home.match(/href="([^"]*main\.css[^"]*)"/)[1]
  const [cv, css] = await Promise.all([get("/cv"), get(new URL(cssPath, "http://x").pathname)])

  // Secondary sections follow the publications.
  const sections = [...cv.matchAll(/<h2 class="section">\s*([^<&]+)/g)].map(m => m[1].trim())
  assert.deepEqual(sections, [
    "Experience", "Working papers", "Patents", "Publications",
    "Invited talks", "Grants", "Awards", "Service", "Mentees", "Teaching"
  ])
  console.log("PASS: secondary sections follow publications, most relevant first")

  // Roles at one institution share an entry, whether jobs or degrees: the
  // institution, dated across all of them, then each role with its own dates.
  const rows = cv.match(/<tr[ >][\s\S]*?<\/tr>/g)
  const group = url => {
    const matches = rows.filter(row => row.includes(`<a href="${url}"><strong>`))
    const [heading, ...roles] = matches[0].split(/<div class="role"[^>]*>/).map(text)
    return { count: matches.length, heading, roles }
  }
  const pareto = group("https://web.archive.org/web/20261119192247/https://pareto.ai/")
  assert.equal(pareto.count, 1)
  assert.equal(pareto.heading, "2023–26 Pareto acquired by Arcfront")
  assert.deepEqual(pareto.roles, ["Chief Scientist 2025–26", "CTO 2025", "Advisor 2023–25"])
  const penn = group("https://upenn.edu")
  assert.equal(penn.count, 1, "Penn jobs and postdoc share an entry")
  assert.equal(penn.heading, "2019→ University of Pennsylvania (Penn)")
  assert.deepEqual(penn.roles.map(role => role.split(" in ")[0]), ["Research fellow", "Senior scientist", "Postdoc"])
  const kaist = group("http://kaist.ac.kr")
  assert.equal(kaist.count, 1, "KAIST visit and degree share an entry")
  assert.deepEqual(kaist.roles.map(role => role.split(" in ")[0]), ["Visiting scholar", "MS"])
  let depth = 0
  for (const tag of cv.match(/<\/?tbody/g)) {
    depth += tag === "<tbody" ? 1 : -1
    assert(depth === 0 || depth === 1, "tbody tags never nest")
  }
  assert.equal(depth, 0, "tbody tags balance")
  console.log("PASS: like items consolidate under one institution")

  // Consolidation must not drop any row's link.
  const csv = require("fs").readFileSync(require("path").join(__dirname, "../_data/CV.csv"), "utf8")
  const urls = csv.split("\n").filter(line => line.includes(",TRUE,")).map(line => (line.match(/,TRUE,[^,]*,(https?:[^,]*),/) || [])[1]).filter(Boolean)
  for (const url of new Set(urls)) assert(cv.includes(`href="${url}"`), `Missing link ${url}`)
  console.log("PASS: every included row keeps its link")

  // Departments are bold (only the marked part, if any), spelled out, and the
  // institution stays bold.
  const pennPostdoc = rows.find(row => row.includes(">the <strong>Wharton</strong> School</a>"))
  assert(pennPostdoc, "Penn postdoc bolds just 'Wharton'")
  assert(pennPostdoc.includes("<strong>Engineering</strong>") && !pennPostdoc.includes("Penn Engineering"))
  assert(pennPostdoc.includes("<strong>University of Pennsylvania</strong>"))
  assert(rows.some(row => /<strong><a [^>]*>Computer Science<\/a><\/strong> at <a [^>]*><strong>Stanford University/.test(row)))
  assert(!/>(CIS|SEAS|OID|CSSLab|U Penn)</.test(cv) && !cv.includes("(U Penn)"), "No abbreviated Penn units")
  console.log("PASS: departments are bold and unabbreviated")

  // Print shows "F. Last" except for Mark and key collaborators.
  assert(cv.includes('<span class="noPrint">Abdullah Almaatouq</span>') === false, "Key collaborators stay in full")
  assert(cv.includes("Duncan J. Watts") && !cv.includes(">D. Watts<"))
  assert(cv.includes('<span class="noPrint">Thomas L. Griffiths</span>') === false)
  assert(cv.includes('<span class="noPrint">Jordan W. Suchow</span><span class="onlyPrint">J. Suchow</span>'))
  assert(!cv.includes(">M. Whiting<"), "Mark is never abbreviated")
  assert(!cv.includes(">T. Collaborative<"), "Group authors are not abbreviated")
  assert(cv.includes('<span class="onlyPrint">A. van Loon</span>'), "Surname particles are kept")
  console.log("PASS: print-only author initials")

  assert(/<a data-cv-pdf href="\/Whiting%20CV%20\([A-Z][a-z]+%20\d{4}\)\.pdf"/.test(cv),
    "CV links its PDF, named for the build month (printed in CI by .github/scripts/cv-pdf.sh)")
  assert(/@bottom-right\s*\{[^}]*counter\(page\)/.test(css), "Printed pages are numbered")
  console.log("PASS: printed pages are numbered")
}

main().catch(err => {
  console.error(`FAIL: ${err.message}`)
  process.exit(1)
})
