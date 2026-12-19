# Markdown to Slides

A static, browser-based Markdown slide editor with progressive/manual (`\\pause`) presentation modes, KaTeX, Mermaid, and PDF export.

Open [the hosted editor](https://lab.cyx2009.top/md2slides/) or serve this directory with any static HTTP server.

Slides are separated by a line containing `---`, except inside a fenced code block. Both backtick and tilde fences are supported, with matching closing markers at least as long as the opening fence. Choose **Manual** mode and insert `\\pause` to reveal content incrementally. The editor saves drafts in your browser's local storage.

Slide boundaries and cursor navigation use the adapter's native block source
ranges, including fences that start on a list-marker line. Compatibility
indentation records the original source line for inserted lines, so a fence's
closing line cannot hide the following separator. Each slide starts with fresh
block-container context; root indented code that merely looks like a fence does
not consume later slide boundaries.

## Markdown parser

Core Markdown uses the locally vendored **markdown-it 14.1.0** (MIT; license:
`assets/js/vendor/markdown-it.LICENSE`). Raw HTML is disabled. Native
Markdown links, images, reference definitions, autolinks, fenced code, tables,
and inline emphasis must be recognized by markdown-it, **not by a second
handwritten Markdown parser**.

The rendering boundary is deliberately split:

- `assets/js/math-plugin.js` is the isolated markdown-it extension for `$$`
  and `\[` display math, plus `$...$`, `\(...\)` and `\[...\]` inline math.
  Formula contents are opaque text: Markdown-like syntax inside a recognized
  formula does not become a nested link, image, or pause command. Within
  markdown-it link-label probes, the extension uses markdown-it's native
  inline rules to skip code spans, links, images, and autolinks, and never
  searches past the active inline parser range (`posMax`).
- `assets/js/markdown-renderer.js` handles output safety (escaped HTML and
  permitted URL schemes), task checkboxes, slide pause controls, Mermaid
  fences, GitHub-style admonitions and table/list legacy compatibility.
  These are presentation adapters, not another parser for standard Markdown.
- `assets/js/index.js` owns slide boundaries (`---`), progression, export
  and browser editor state.

The math plugin is tested on its own in `tests/math-plugin.spec.cjs`: when
input contains **no math delimiters**, installing it must produce the same
HTML as untouched markdown-it. The suite also asserts formula opacity and
interaction with native Markdown links. Any future extension that changes
math-free Markdown must be treated as a regression.

Compatibility preprocessing is limited to legacy two-space list indentation
and escaped/code-span pipe protection for tables. Display math is parsed
directly inside lists and quotes, not turned into temporary code fences.
External syntax rendering (KaTeX and Mermaid) remains in the slide runtime.

Compatibility transforms respect native block ranges and inline tokens:
code/math contents cannot change list state, and continuation paragraphs only
split at top-level soft breaks. Temporary table markers are reserved against
both authored characters and native entity decoding; reference links/images
retain their identity when either a visible or explicit label contains
protected pipes, including full, collapsed and shortcut reference forms.
Math probes share range-specific skip caches and honor container boundaries.
Unclosed math uses parse-local literal closer indexes, including inline fallback,
so repeated openers do not rescan the remaining document. A cached dedent failure
is reused only after checking that the current container still ends there and no
physical closer occurs before it; quote/list and virtual-suffix views cannot turn
that failure into a document-wide missing-closer result. Regression tests bound
both block-parser work and execution time for thousands of unmatched openers.
List-owned indented code is rebuilt from native token content so marker-like
code remains opaque. A display-math closing line may also open a list or code
fence: compatibility processing follows its exact source spans while keeping
the physical suffix and its native indentation/code-block priority intact.

The vendored Markdown parser and math extension are local scripts; core
Markdown preview does not require a CDN. Link/image URL protocols remain
restricted at render time. The legacy two-space-or-one-tab list presentation
convention is preserved, including continuation paragraphs.

## Lists

Indented unordered and ordered lists render as properly nested list items. Consecutive task items share a single task list, and nested list items reveal independently in automatic progressive mode. Indent nested items by two or more spaces (or a tab). Indented continuation paragraphs, fenced code blocks, and display math remain inside their owning list items.

## Tables

GitHub-style tables support escaped pipes (`\|`) and pipes inside inline code. Table separators must match the number of header columns. Body rows with missing cells are padded, and extra cells are ignored. Headings, blockquotes, and list items following a table remain separate blocks even if they contain pipes.

## Regression tests

From this directory:

```sh
npm ci
npx playwright install chromium firefox webkit
npm test
```

若浏览器已安装在项目缓存 `node_modules/.cache/ms-playwright` 中，测试时需使用同一路径，避免误报缺少可执行文件。PowerShell 中可运行：

```powershell
$env:PLAYWRIGHT_BROWSERS_PATH = Join-Path (Get-Location) 'node_modules/.cache/ms-playwright'
npm test
```

`npm run test:parser` runs dependency-free Node tests before browser tests.
They compare character preservation against the vendored parser, cover every
BMP private-use entity plus supplementary fallback, and check list/table/math
interactions. Adversarial math cases run with a VM timeout to catch runaway
probing and stack growth without hanging the test process.

The browser tests also verify the markdown-it adapter, including list continuations, nested code/math blocks, task items, table cell parsing, code fence boundaries, nested `\\pause`, Markdown link parsing, Mermaid/URL HTML safety, image-only progressive steps, and empty-draft persistence, and PDF export lifecycle handling. Lifecycle/parser tests stub rendering dependencies; integration tests use real local libraries with external requests blocked.

PDF export waits for Mermaid render callbacks, images and fonts before capturing pages. Print export keeps the printable DOM until `afterprint` (with a fallback timeout). If an export fails, an error message is shown and editor controls are restored. Rendering is still browser-dependent; verify the exported document before presenting.

## Reliability and acceptance

静态 Markdown 幻灯片工具。直接部署本目录即可，解析器、公式字体、图表、代码高亮和 PDF 库均包含在 `assets/js/vendor/`，运行时不需要连接 CDN。

Markdown 中的网络图片默认显示占位，不发出图片请求；相对地址和同源地址也受此规则约束，避免它们通过重定向联系其他主机。预览上方会列出图片地址，只有点击 **Load images** 才允许当前文档中的这些精确地址加载。加载可能联系外部、回环或内网主机，并跟随服务端重定向，因此只应对可信文档启用；已授权图片不发送页面 Referer，但这不隐藏客户端 IP 或浏览器自动附带的凭据。新增地址仍需再次授权；**Block images** 清除授权，无法撤销已经发出的请求。授权只留在本标签页内存中，刷新页面、导入、恢复或加载示例均会重置，不随草稿保存。内嵌 PNG/JPEG/GIF/WebP 的 base64 数据图片仍可直接显示，危险协议和 SVG data URL 继续被拒绝。

内置示例只引用本地图片，首次打开无需访问第三方图片主机。隔离图表的 CSP nonce 和消息令牌使用 [`crypto.getRandomValues()`](https://developer.mozilla.org/en-US/docs/Web/API/Crypto/getRandomValues) 生成，兼容不提供 `randomUUID()` 的普通 HTTP 页面；若安全随机源不可用，会明确报错并阻止导出。

## 本地运行与验证

需要 Node.js 22 或更新版本：

```sh
npm ci
npm start
```

打开 <http://127.0.0.1:4173>。端口被占用时可设置 `MD2SLIDES_PORT`。

本地服务器仅监听 `127.0.0.1`，只接受 `127.0.0.1` 或 `localhost` 加实际监听端口的 Host。公开范围限于首页和 `assets/` 内的运行资源；包配置、测试、依赖目录、验收报告和草稿文件不通过服务器提供。测试所需的本地图片重定向端点仅在 Playwright 显式开启测试模式时存在。`npm run test:server` 使用真实 HTTP 请求验证 Host、资源边界和路径限制。

```sh
npx playwright install chromium firefox webkit
npm test
```

Chromium 执行完整回归；Firefox、WebKit 验证真实依赖预览、草稿冲突、公式错误处理、渲染安全、图片导出和键盘快捷键。`npm run test:integration` 使用真实本地依赖并阻断外网，在 Chromium 中还会解析实际生成的两种 PDF，检查页数、页序、文字、图表标签、图片与链接。测试输出在 `test-results/`。`npm run test:security` 单独验证安全依赖版本及受控资源消耗回归。

依赖版本和间接依赖由 `package-lock.json` 固定。更新依赖后运行 `npm run vendor` 生成浏览器文件、公式字体和许可证，并将生成文件一起提交。当前浏览器库版本记录在 `assets/js/vendor/versions.json`；安全回归同时核对 npm 依赖和实际打包内容。

jsPDF 已固定为 4.2.1，发布的 UMD 文件也在依赖回归中逐字节核对。`npm run audit:dependencies` 单独检查当前安全公告，发现中等及以上风险时失败；浏览器回归通过和依赖审计通过分别记录。CI 的 token 权限限定为 `contents: read`，checkout 不保存 Git 凭据。

三个 GitHub Actions 已固定为经官方发布记录核验的完整提交 SHA，并保留版本注释。Dependabot 每月为这三个 action 提出更新 PR，需审阅并合入后才生效；没有启用其他项目的 npm 更新。

上游预打包文件的内嵌依赖需要单独核对：Mermaid 12.3.0 的 UMD 内已识别 DOMPurify 3.4.17、KaTeX 0.18.11，独立加载的主 KaTeX 为 0.19.1。npm 锁文件中的传递依赖不会替换这些内嵌副本。`scripts/mermaid-bundle-inventory.json` 记录上游 bundle 指纹和已识别版本，并随 vendor 输出；上游文件变化时生成脚本会要求重新核查。该清单仅记录这些已识别模块，不是完整的依赖安全审计。

## 草稿与文件

- 只有编辑过的内容会自动保存。多个标签页使用修订检查，并在浏览器支持时通过 Web Locks 串行保存；冲突不会自动替换另一标签页的草稿。
- 编辑中的恢复副本按标签页独立保存。关闭页面仅保存恢复副本；重新打开后可用 **Recover draft** 选择内容，再按 **Save** 保存为当前文档。
- 支持 Web Locks 时，标签页持有生命周期锁；浏览器崩溃释放锁后，工作副本会降为受保留规则约束的恢复历史。不支持 Web Locks 或没有存活信息的旧记录使用 24 小时租约，并通过心跳和页面恢复事件续约、广播探测确认活跃。长期冻结且无法回应或续约的无锁标签页可能在租约过期后被归为历史，并按容量及份数回收；恢复页面会先保存当前内存中的编辑并核对共享版本。浏览器拒绝探测或存储访问时，会保守保留未知副本；保存受阻时可用 Download .md 保留原文。
- **Load Sample**、**Import .md** 和恢复操作替换内容前均需确认并成功备份。历史恢复副本最多保留 20 份，并受存储容量限制；空间不足时会回收可淘汰历史并重试，打开标签页的工作副本独立保留。
- **Download .md** 将编辑器原文下载为文件。浏览器存储不可用时会显示提示；请下载文件保存内容。

## 验收步骤

1. 同时打开两个标签页，先在 A 保存新内容，再在保留旧内容的 B 编辑并等待 10 秒。B 应提示冲突，A 保存的正文应保留；B 的编辑可以下载或恢复。B 按 Save 时应要求确认。
2. 输入一段内容，点击 Load Sample 并取消，内容应保持。再次确认加载后，原内容应出现在 Recover draft 中。
3. 输入 `$x^2+1$`、`\$literal\$` 和行内代码 `` `$code$` ``。只有第一项应成为公式。错误的 LaTeX 应显示错误样式，并阻止两种 PDF 导出。
4. 导入包含列表和 `\pause` 的 Markdown，分别切换 Auto、Manual，检查前后翻页、编辑器光标定位及两种 PDF 的页序。
5. 导入和下载包含中文或空内容的 `.md`，核对原文一致。断网后再验证公式、Mermaid 和代码高亮。
6. 反复保存较大的文档，检查历史回收后仍能保存新稿；如果空间确实不足，正文保持并提示下载，不会清除其他标签页的工作副本。
7. 打开带网络图片的 Markdown，默认应显示占位且不请求图片，包含未显示的幻灯片也一样。检查地址后点击 **Load images**，才会加载当前文档的图片；新增地址、重新导入或刷新后应再次等待授权。未授权图片存在时，两种 PDF 都会提示先加载或移除图片。授权后，图片 PDF 使用允许跨域读取的图片时应完整导出；图片不允许跨域读取时应显示错误，并可改用打印导出。相对链接在 PDF 中应解析为网页里的完整目标地址。

公式边界只由 math-plugin 识别，后处理仅渲染数学 token 对应的节点，不扫描普通 HTML 文本。每张基础幻灯片保存一个共享模板，渐进页仅保存步骤索引，预览和 PDF 导出时才生成当前页 DOM；未修改的基础页会复用编译结果。原有列表缩进、表格和幻灯片分隔扩展继续兼容。

Mermaid 在不共享源的沙箱 iframe 中完成 SVG 测量，CSP 只允许固定的本地图表脚本，阻止测量阶段加载图片、字体或其他网络资源。返回的 SVG 还会校验命名空间、清理危险节点和资源引用，并把 CSS 限制在图表范围。公式和甘特图的资源消耗回归在带内存与时间上限的独立进程中执行，不在交互页面运行危险输入。

安全依赖回归依据上游公告：[Mermaid CSS 注入](https://github.com/mermaid-js/mermaid/security/advisories/GHSA-xcj9-5m2h-648r)、[Mermaid 甘特图死循环](https://github.com/mermaid-js/mermaid/security/advisories/GHSA-6m6c-36f7-fhxh)、[KaTeX 宏展开限制绕过](https://github.com/KaTeX/KaTeX/security/advisories/GHSA-64fm-8hw2-v72w)。这些定向验证覆盖已列出的风险，不等同于全面安全审计。
