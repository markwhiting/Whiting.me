const assert = require("assert/strict")

// Every post that shows an image in link previews must point at a real image.
const base = "http://127.0.0.1:4000"

async function main() {
  const archive = await (await fetch(`${base}/all`)).text()
  const posts = [...archive.matchAll(/<a href="([^"]+)" target="_self"\s*><strong>/g)].map(m => m[1])
  assert(posts.length > 0, "Archive lists posts")
  let previews = 0
  for (const post of posts) {
    const html = await (await fetch(base + post)).text()
    for (const [, url] of html.matchAll(/<meta (?:property="og|name="twitter):image" content="([^"]+)"/g)) {
      const res = await fetch(base + new URL(url).pathname)
      assert(res.ok && res.headers.get("content-type").startsWith("image/"), `${post}: preview image ${url}`)
      previews++
    }
  }
  assert(previews > 0, "Posts have preview images")
  console.log(`PASS: ${previews} preview images across ${posts.length} posts load`)
}

main().catch(err => {
  console.error(`FAIL: ${err.message}`)
  process.exit(1)
})
