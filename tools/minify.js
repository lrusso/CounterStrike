#!/usr/bin/env node
// Makes CounterStrike.min.js, the script that CounterStrike.htm loads, from
// CounterStrike.js.
//
// Usage: node tools/minify.js (from any folder)
//
// It runs Terser, at the version that tools/package.json gives
// (devDependencies), through npx. npx keeps it in its own cache (~/.npm/_npx),
// out of the project: a node_modules folder in the project would be read by
// tools/prettier.js and tools/eslint.js, which read every file under the folder
// they run in. The first run downloads Terser; later runs work offline.
//
// The options keep the minified script as fast as CounterStrike.js, with the
// same memory (see AGENTS.md, "Layout"):
//   - Terser's compressor inlines a function called from one place as a
//     function expression at that place (its reduce_funcs option). In the port
//     such a function is often called every frame, for every vertex or bone
//     (R_StudioBuildArrayNormalMesh, StudioSlerpBones...): the inlined copy
//     makes a new closure at each call, which V8 did not optimize, and about
//     18 MB of garbage a second in a match, which keeps V8's young generation
//     at its largest (the tab about 75 MB bigger while playing).
//   - ascii_only: Terser writes the \u escapes of the strings as the
//     characters themselves, and one character above U+00FF makes Chrome keep
//     the whole text of the script as two bytes a character (7.4 MB, not 3.7).
//   - wrap_func_args=false: Terser puts a function given as an argument in
//     parentheses, which makes V8 compile it at once, before it is called.
"use strict"
var childProcess = require("child_process")
var fs = require("fs")
var path = require("path")

var ROOT = path.join(__dirname, "..")
var SOURCE = path.join(ROOT, "CounterStrike.js")
var OUTPUT = path.join(ROOT, "CounterStrike.min.js")
var TERSER_OPTIONS = [
  "--compress",
  "reduce_funcs=false",
  "--mangle",
  "--format",
  "ascii_only=true,wrap_func_args=false",
]

// The licenses ask for it: Terser takes out all the comments, the notices of
// the sections too (see the header of CounterStrike.js).
var NOTICE =
  "/* CounterStrike: xash3d-fwgs, cs16-client, ReGameDLL_CS and mainui_cpp in " +
  "JavaScript. A combined work: parts under the GNU GPL 3.0 or later, the GPL " +
  "2.0 or later, the MIT and BSD licenses and the public domain, and parts of " +
  "the Half-Life 1 SDK under Valve's license (free, non-commercial use with " +
  "Valve's games only; not compatible with the GPL). Given free of charge, for " +
  "non-commercial use, with no game data. See LICENSE.TXT and " +
  "LICENSE-OTHERS.TXT. */\n"

function megabytes(bytes) {
  return (bytes / 1048576).toFixed(2) + " MB"
}

function main() {
  var tools = JSON.parse(
    fs.readFileSync(path.join(__dirname, "package.json"), "utf8")
  )
  var version = tools.devDependencies.terser
  var npx = process.platform === "win32" ? "npx.cmd" : "npx"
  var args = ["--yes", "--package=terser@" + version, "--", "terser", SOURCE]
  var env = {}
  var name
  var result
  var text
  var i

  args = args.concat(TERSER_OPTIONS, ["--output", OUTPUT])
  for (name in process.env) {
    env[name] = process.env[name]
  }
  // the 12 MB of CounterStrike.js need more than Node's default heap
  env.NODE_OPTIONS = "--max-old-space-size=8192"

  // eslint-disable-next-line
  console.log("terser@" + version + " " + TERSER_OPTIONS.join(" "))
  result = childProcess.spawnSync(npx, args, { env: env, stdio: "inherit" })
  if (result.error) {
    throw result.error
  }
  if (result.status !== 0) {
    process.exit(result.status || 1)
  }

  text = NOTICE + fs.readFileSync(OUTPUT, "utf8")
  fs.writeFileSync(OUTPUT, text)
  for (i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) > 127) {
      throw new Error("CounterStrike.min.js has a character that is not ASCII")
    }
  }
  // eslint-disable-next-line
  console.log(
    "CounterStrike.js " +
      megabytes(fs.statSync(SOURCE).size) +
      " -> CounterStrike.min.js " +
      megabytes(text.length)
  )
}

main()
