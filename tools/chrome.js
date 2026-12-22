#!/usr/bin/env node
// Runs the port in headless Chrome for tests: makes a debug copy of
// CounterStrike.js, a test page that loads the game zip without the file
// picker, and drives the page through the DevTools protocol.
//
// Usage: node tools/chrome.js [options]
//
//   --zip FILE       the game zip (valve/ and cstrike/ at its root); default
//                    ~/Downloads/valve.zip. The zip is only read.
//   --seconds N      how long to run (default 30)
//   --args "..."     the game arguments, after the ones of embedCounterStrike
//                    (default "-dev 2")
//   --steps "..."    ";;"-separated steps "SECONDS:KIND:VALUE", KIND one of
//                    key (press and release a key: a character or Enter,
//                    Escape, Space, Tab, Up, Down, Left, Right, Backquote,
//                    Backspace),
//                    down / up (hold / release a key), mdown / mup (mouse
//                    button, VALUE left or right), click (move the mouse to
//                    VALUE "x,y" and click there), eval (an expression, see
//                    below) or shot (a screenshot, VALUE is its file name)
//   --eval "..."     ";;"-separated expressions printed every --every seconds
//   --every N        seconds between the --eval prints and screenshots
//                    (default 0: no periodic screenshots)
//   --out DIR        where the debug copy, the page, the Chrome profile and the
//                    screenshots go (default: a folder in the system temp)
//   --chrome FILE    the Chrome binary (default: the macOS one)
//   --hang           pause the page when it does not answer for 4 seconds
//                    and print the stack (finds infinite loops)
//   --es5            before the page loads, remove from it everything that
//                    ES5 does not have (Map, Promise, Math.imul, [].fill,
//                    "".includes, the later methods of typed arrays...; see
//                    es5only.js), to run the port as in a browser that only
//                    has ES5: a use of the later library fails there
//
// An expression runs inside the engine module, or inside another module when
// it starts with "ref|", "client|", "server|" or "menu|" (for example
// "ref|tr.framecount"), so it sees the names of that module.
//
// Chrome runs muted, with its own profile in --out. The page has focus
// emulation, or the engine pauses as in a window without focus.
"use strict"
var cp = require("child_process")
var fs = require("fs")
var os = require("os")
var path = require("path")

var opt = {
  zip: path.join(os.homedir(), "Downloads", "valve.zip"),
  seconds: 30,
  args: "-dev 2",
  steps: "",
  eval: "",
  every: 0,
  out: path.join(os.tmpdir(), "counterstrike-chrome"),
  chrome: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  hang: false,
  es5: false,
}

var argv = process.argv.slice(2)
for (var i = 0; i < argv.length; i++) {
  var name = argv[i].replace(/^--/, "")
  if (name === "hang" || name === "es5") {
    opt[name] = true
  } else if (Object.prototype.hasOwnProperty.call(opt, name)) {
    i = i + 1
    opt[name] = typeof opt[name] === "number" ? Number(argv[i]) : argv[i]
  } else {
    throw new Error("unknown option " + argv[i])
  }
}

var out = path.resolve(opt.out)
var zip = path.resolve(opt.zip)
fs.mkdirSync(out, { recursive: true })

// the debug copy: each module gets an eval hook on window
var text = fs.readFileSync(path.join(__dirname, "..", "CounterStrike.js"), "utf8")
;["engine", "ref", "client", "server", "menu"].forEach(function (m) {
  var head = "  function CS_" + m + "() {\n"
  if (text.split(head).length !== 2) {
    throw new Error("no single " + head.trim() + " in CounterStrike.js")
  }
  text = text.replace(
    head,
    head +
      "    globals.window.__cs_eval" +
      (m === "engine" ? "" : "_" + m) +
      " = function (s) { return eval(s) }\n"
  )
})
fs.writeFileSync(path.join(out, "joined-dbg.js"), text)

// the page: loads the zip with XHR (Chrome runs with file access from files)
fs.writeFileSync(
  path.join(out, "run.htm"),
  [
    "<!doctype html>",
    '<html lang="en"><head><meta charset="UTF-8"><title>Counter-Strike test</title>',
    "<style>html,body{margin:0;background:#000}",
    "#game{position:fixed;left:0;top:0;right:0;bottom:0}</style></head>",
    '<body><div id="game"></div><script src="joined-dbg.js"></script><script>',
    "var xhr = new XMLHttpRequest()",
    "xhr.open('GET', " + JSON.stringify("file://" + zip) + ", true)",
    "xhr.responseType = 'arraybuffer'",
    "xhr.onload = function () {",
    "  embedCounterStrike({ container: 'game', gameFile: xhr.response,",
    "    args: decodeURIComponent(location.hash.slice(1)).split(' ').filter(Boolean),",
    "    cbStarted: function () { console.log('cbStarted') } })",
    "}",
    "xhr.send(null)",
    "</script></body></html>",
  ].join("\n")
)

var page = "file://" + path.join(out, "run.htm") + "#" + encodeURIComponent(opt.args)
var port = 9300 + Math.floor(Math.random() * 500)
var profile = path.join(out, "chrome-profile")
fs.rmSync(profile, { recursive: true, force: true })
fs.mkdirSync(profile)

var chrome = cp.spawn(
  opt.chrome,
  [
    "--headless=new",
    "--mute-audio",
    "--no-first-run",
    "--no-default-browser-check",
    "--user-data-dir=" + profile,
    "--allow-file-access-from-files",
    "--window-size=1024,768",
    "--enable-unsafe-swiftshader",
    "--use-angle=swiftshader",
    "--remote-debugging-port=" + port,
    "about:blank",
  ],
  { stdio: "ignore" }
)
process.on("exit", function () {
  try {
    chrome.kill("SIGKILL")
  } catch (err) {
    // already gone
  }
})
setTimeout(
  function () {
    log("deadline: the page did not finish")
    process.exit(1)
  },
  (opt.seconds + 25) * 1000
)

var t0 = Date.now()

function stamp() {
  return ((Date.now() - t0) / 1000).toFixed(1)
}

function log(s) {
  // eslint-disable-next-line
  console.log(stamp() + " " + s)
}

function sleep(ms) {
  return new Promise(function (r) {
    setTimeout(r, ms)
  })
}

var KEYS = {
  Enter: [13, "Enter", "\r"],
  Escape: [27, "Escape", ""],
  Space: [32, " ", " "],
  Tab: [9, "Tab", ""],
  Up: [38, "ArrowUp", ""],
  Down: [40, "ArrowDown", ""],
  Left: [37, "ArrowLeft", ""],
  Right: [39, "ArrowRight", ""],
  Backquote: [192, "`", "`"],
  Backspace: [8, "Backspace", ""],
}

function keyEvent(type, v) {
  var k = KEYS[v]
  var p
  if (k) {
    p = { code: k[1], key: k[1], vk: k[0], text: k[2] }
  } else {
    p = {
      code: /[0-9]/.test(v) ? "Digit" + v : "Key" + v.toUpperCase(),
      key: v,
      vk: v.toUpperCase().charCodeAt(0),
      text: v,
    }
  }
  var ev = {
    type: type,
    windowsVirtualKeyCode: p.vk,
    nativeVirtualKeyCode: p.vk,
    key: p.key,
    code: p.code,
  }
  if (type === "keyDown" && p.text) {
    ev.text = p.text
  }
  return ev
}

function evalExpression(v) {
  var fn = "__cs_eval"
  var m = /^(ref|client|server|menu)\|/.exec(v)
  if (m) {
    fn = "__cs_eval_" + m[1]
    v = v.substring(m[0].length)
  }
  return (
    "(function(){try{return String(window." +
    fn +
    "(" +
    JSON.stringify(v) +
    "))}catch(e){return 'ERR '+e}})()"
  )
}

async function main() {
  var targets = null
  for (var n = 0; n < 50 && !targets; n++) {
    await sleep(200)
    try {
      targets = await (await fetch("http://127.0.0.1:" + port + "/json")).json()
    } catch (err) {
      targets = null
    }
  }
  if (!targets) {
    throw new Error("Chrome did not start")
  }
  var target = targets.filter(function (x) {
    return x.type === "page"
  })[0]
  var ws = new WebSocket(target.webSocketDebuggerUrl)
  var id = 0
  var pending = {}

  function send(method, params) {
    id = id + 1
    var myid = id
    ws.send(JSON.stringify({ id: myid, method: method, params: params || {} }))
    return new Promise(function (r) {
      pending[myid] = r
    })
  }

  async function evaluate(v) {
    var r = await send("Runtime.evaluate", {
      expression: evalExpression(v),
      returnByValue: true,
    })
    return r && r.result ? r.result.value : JSON.stringify(r)
  }

  async function shot(file) {
    var r = await send("Page.captureScreenshot", { format: "png" })
    if (r && r.data) {
      fs.writeFileSync(path.join(out, file + ".png"), Buffer.from(r.data, "base64"))
    }
  }

  ws.onmessage = function (m) {
    var msg = JSON.parse(m.data)
    if (msg.id && pending[msg.id]) {
      pending[msg.id](msg.result)
      delete pending[msg.id]
    } else if (msg.method === "Runtime.consoleAPICalled") {
      log(
        msg.params.args
          .map(function (a) {
            return a.value !== undefined ? a.value : a.description
          })
          .join(" ")
          .replace(/\n$/, "")
      )
    } else if (msg.method === "Runtime.exceptionThrown") {
      var d = msg.params.exceptionDetails
      log("[exception] " + (d.exception ? d.exception.description : d.text))
    } else if (msg.method === "Log.entryAdded") {
      log("[log." + msg.params.entry.level + "] " + msg.params.entry.text)
    } else if (msg.method === "Debugger.paused") {
      log("[paused] " + msg.params.reason)
      msg.params.callFrames.slice(0, 25).forEach(function (cf) {
        // eslint-disable-next-line
        console.log(
          "    at " +
            (cf.functionName || "?") +
            " (joined-dbg.js line " +
            (cf.location.lineNumber + 1) +
            ")"
        )
      })
      ws.send(JSON.stringify({ id: 999999, method: "Debugger.resume", params: {} }))
    }
  }

  await new Promise(function (r) {
    ws.onopen = r
  })
  await send("Runtime.enable")
  await send("Log.enable")
  await send("Page.enable")
  await send("Emulation.setFocusEmulationEnabled", { enabled: true })
  if (opt.es5) {
    await send("Page.addScriptToEvaluateOnNewDocument", {
      source: require("./es5only.js").source,
    })
  }
  if (opt.hang) {
    await send("Debugger.enable")
  }
  await send("Page.navigate", { url: page })

  var hangReported = false
  if (opt.hang) {
    setInterval(function () {
      if (hangReported || Date.now() - t0 < 20000) {
        return
      }
      var answered = false
      send("Runtime.evaluate", { expression: "1" }).then(function () {
        answered = true
      })
      setTimeout(function () {
        if (!answered && !hangReported) {
          hangReported = true
          log("[hang] the page did not answer in 4 s, pausing it")
          ws.send(
            JSON.stringify({ id: 999993, method: "Debugger.pause", params: {} })
          )
        }
      }, 4000)
    }, 2000)
  }

  var steps = opt.steps
    .split(";;")
    .filter(Boolean)
    .map(function (x) {
      var p1 = x.indexOf(":")
      var p2 = x.indexOf(":", p1 + 1)
      return {
        at: Number(x.substring(0, p1)),
        kind: x.substring(p1 + 1, p2),
        value: x.substring(p2 + 1),
        done: false,
      }
    })
  var evals = opt.eval.split(";;").filter(Boolean)
  var shots = 0
  var nextPeriodic = Date.now() + (opt.every || 0.5) * 1000
  var end = t0 + opt.seconds * 1000

  while (Date.now() < end) {
    await sleep(100)
    var now = (Date.now() - t0) / 1000
    for (var s = 0; s < steps.length; s++) {
      var st = steps[s]
      if (st.done || st.at > now) {
        continue
      }
      st.done = true
      if (st.kind === "key") {
        await send("Input.dispatchKeyEvent", keyEvent("keyDown", st.value))
        await sleep(60)
        await send("Input.dispatchKeyEvent", keyEvent("keyUp", st.value))
      } else if (st.kind === "down" || st.kind === "up") {
        await send(
          "Input.dispatchKeyEvent",
          keyEvent(st.kind === "down" ? "keyDown" : "keyUp", st.value)
        )
      } else if (st.kind === "click") {
        var xy = st.value.split(",").map(Number)
        await send("Input.dispatchMouseEvent", {
          type: "mouseMoved",
          x: xy[0],
          y: xy[1],
        })
        await sleep(60)
        await send("Input.dispatchMouseEvent", {
          type: "mousePressed",
          x: xy[0],
          y: xy[1],
          button: "left",
          buttons: 1,
          clickCount: 1,
        })
        await sleep(60)
        await send("Input.dispatchMouseEvent", {
          type: "mouseReleased",
          x: xy[0],
          y: xy[1],
          button: "left",
          buttons: 0,
          clickCount: 1,
        })
      } else if (st.kind === "mdown" || st.kind === "mup") {
        await send("Input.dispatchMouseEvent", {
          type: st.kind === "mdown" ? "mousePressed" : "mouseReleased",
          x: 512,
          y: 384,
          button: st.value || "left",
          buttons: st.kind === "mdown" ? 1 : 0,
          clickCount: 1,
        })
      } else if (st.kind === "shot") {
        await shot(st.value)
      } else if (st.kind === "eval") {
        log("EVAL " + st.value + " => " + (await evaluate(st.value)))
        continue
      }
      log("step " + st.kind + " " + st.value)
    }
    if (Date.now() < nextPeriodic) {
      continue
    }
    nextPeriodic = Date.now() + (opt.every || 0.5) * 1000
    for (var k = 0; k < evals.length; k++) {
      log("EVAL " + evals[k] + " => " + (await evaluate(evals[k])))
    }
    if (opt.every) {
      shots = shots + 1
      await shot("shot" + shots)
    }
  }
  await shot("shot-final")
  ws.close()
  process.exit(0)
}

main().catch(function (e) {
  log("error " + e)
  process.exit(1)
})
