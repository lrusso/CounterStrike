#!/usr/bin/env node
// Static checker for the port (see PORTING.md).
//
// Usage: node tools/check.js [--module NAME] [--file PATH] [--undefined]
//                            [--quiet]
//
//  1. Parses CounterStrike.js and the script of CounterStrike.htm as ES5
//     scripts (acorn, ecmaVersion 5), and reports the characters that are not
//     ASCII in CounterStrike.js.
//  2. Reports top level names declared more than once: among the shared
//     sections, and inside each module (the function CS_<module>), and the
//     top level names of a module that hide a shared one.
//  3. With --undefined: reports the names that are used but not declared
//     anywhere a section can see them (its module, the shared sections, the
//     ES5 and browser globals).
//  4. Reports what the port must not use: ++ and -- outside the update of a
//     for, +=, function declarations inside blocks, the parts of the
//     standard library that came after ES5 (String includes/startsWith/...,
//     Array fill/findIndex/from, Object.assign, Math.imul/trunc/sign/...,
//     Number.isInteger...), a Promise's then outside Q_WhenDone, and the
//     browser storage APIs.
//
// The sections of CounterStrike.js: each one starts after its line
// "//### <path> ###..." and ends before the next one or before a "//####"
// line. Its path starts with its module (shared for the shared sections).
//
// --module NAME (shared, engine, filesystem, ref, menu, client, server) and
// --file PATH (the path of a section, such as engine/common/cmd.js; may be
// given more than once) only report the problems of those sections. Problems
// are reported as "CounterStrike.js:line (section): text".
//
// acorn is a dependency of the tools only (tools/package.json): run npm
// install in tools/ once, or set NODE_PATH to a node_modules folder that
// has it.
"use strict"
var fs = require("fs")
var path = require("path")
var acorn = require("acorn")

var FILE = path.join(__dirname, "..", "CounterStrike.js")
var PAGE = path.join(__dirname, "..", "CounterStrike.htm")

// the modules, in the order they are in the file
var MODULES = ["filesystem", "ref", "menu", "client", "server", "engine"]

var args = process.argv.slice(2)
var onlyModule = null
var onlyFiles = []
var showUndefined = false
var quiet = false
for (var a = 0; a < args.length; a++) {
  if (args[a] === "--module") {
    a = a + 1
    onlyModule = args[a]
  } else if (args[a] === "--file") {
    a = a + 1
    onlyFiles.push(args[a])
  } else if (args[a] === "--undefined") {
    showUndefined = true
  } else if (args[a] === "--quiet") {
    quiet = true
  } else {
    throw new Error("unknown argument " + args[a])
  }
}

var problems = 0
var counts = {}

function wanted(file, module) {
  if (onlyFiles.length) {
    return onlyFiles.indexOf(file) >= 0
  }
  if (onlyModule) {
    return module === onlyModule
  }
  return true
}

function report(kind, file, module, line, text) {
  counts[kind] = (counts[kind] || 0) + 1
  if (!wanted(file, module)) {
    return
  }
  problems = problems + 1
  if (!quiet) {
    // eslint-disable-next-line
    console.log(
      "CounterStrike.js:" + line + (file ? " (" + file + ")" : "") + ": " + text
    )
  }
}

// 1. the file and the script of the page, as ES5
var source = fs.readFileSync(FILE, "utf8")
var fileLines = source.split("\n")

// the sections, { file, module, line, lines }: the path of the section, its
// module, the line where its text starts (1 based, after its "//###" line)
// and its number of lines
var sections = []
fileLines.forEach(function (l, i) {
  var m = /^\s*\/\/### ([\w./-]+\.js) #+$/.exec(l)
  var last = sections[sections.length - 1]
  if (m || /^\s*\/\/####/.test(l)) {
    if (last && last.lines < 0) {
      last.lines = i + 1 - last.line
    }
  }
  if (m) {
    sections.push({ file: m[1], module: m[1].split("/")[0], line: i + 2, lines: -1 })
  }
})
if (sections.length && sections[sections.length - 1].lines < 0) {
  sections[sections.length - 1].lines =
    fileLines.length + 1 - sections[sections.length - 1].line
}

// the section of a line of the file
function where(line) {
  var lo = 0
  var hi = sections.length - 1
  var best = null
  while (lo <= hi) {
    var mid = (lo + hi) >> 1
    if (sections[mid].line <= line) {
      best = sections[mid]
      lo = mid + 1
    } else {
      hi = mid - 1
    }
  }
  if (!best || line >= best.line + best.lines) {
    return { file: "", module: "", line: line }
  }
  return { file: best.file, module: best.module, line: line }
}

var asciiReported = Object.create(null)
fileLines.forEach(function (l, i) {
  if (/[^\x00-\x7f]/.test(l)) {
    var w = where(i + 1)
    if (!asciiReported[w.file]) {
      asciiReported[w.file] = true
      report("ascii", w.file, w.module, i + 1, "a character that is not ASCII")
    }
  }
})

var pageScripts = /<script>([\s\S]*?)<\/script>/g
var page = fs.readFileSync(PAGE, "utf8")
var pm
while ((pm = pageScripts.exec(page))) {
  try {
    acorn.parse(pm[1], { ecmaVersion: 5, sourceType: "script" })
  } catch (err) {
    problems = problems + 1
    counts.syntax = (counts.syntax || 0) + 1
    // eslint-disable-next-line
    console.log("CounterStrike.htm: the script is not ES5: " + err.message)
  }
}

var ast
try {
  ast = acorn.parse(source, {
    ecmaVersion: 5,
    sourceType: "script",
    locations: true,
  })
} catch (err) {
  var at = err.loc ? where(err.loc.line) : { file: "", line: 0 }
  // eslint-disable-next-line
  console.log(
    "CounterStrike.js:" +
      at.line +
      (at.file ? " (" + at.file + ")" : "") +
      ": not ES5: " +
      err.message
  )
  // eslint-disable-next-line
  console.log(problems + 1 + " problems (stopped: the file does not parse)")
  process.exit(1)
}

function reportAt(kind, node, text) {
  var w = where(node.loc.start.line)
  report(kind, w.file, w.module, w.line, text)
}

// The ES5 and browser names that the code may use without declaring them.
var GLOBALS = Object.create(null)
;(
  "undefined NaN Infinity Object Function Array String Number Boolean Math Date " +
  "RegExp Error EvalError RangeError ReferenceError SyntaxError TypeError " +
  "URIError JSON parseInt parseFloat isNaN isFinite encodeURIComponent " +
  "decodeURIComponent encodeURI decodeURI escape unescape arguments eval " +
  "ArrayBuffer DataView Int8Array Uint8Array Uint8ClampedArray Int16Array " +
  "Uint16Array Int32Array Uint32Array Float32Array Float64Array " +
  "window document navigator performance location console setTimeout " +
  "clearTimeout setInterval clearInterval requestAnimationFrame " +
  "cancelAnimationFrame AudioContext webkitAudioContext FileReader Blob URL " +
  "Image ImageData HTMLCanvasElement WebGLRenderingContext KeyboardEvent " +
  "MouseEvent Event global process require module"
)
  .split(" ")
  .forEach(function (n) {
    GLOBALS[n] = true
  })

var ES6_MEMBERS = {
  includes: 1,
  startsWith: 1,
  endsWith: 1,
  repeat: 1,
  padStart: 1,
  padEnd: 1,
  codePointAt: 1,
  fill: 1,
  findIndex: 1,
  copyWithin: 1,
  localStorage: 1,
  sessionStorage: 1,
  indexedDB: 1,
  openDatabase: 1,
}
var ES6_STATIC = {
  Object: { assign: 1, is: 1, keys: 0, setPrototypeOf: 1, entries: 1, values: 1 },
  Array: { from: 1, of: 1 },
  Math: {
    imul: 1,
    trunc: 1,
    sign: 1,
    fround: 1,
    log2: 1,
    log10: 1,
    log1p: 1,
    expm1: 1,
    hypot: 1,
    cbrt: 1,
    clz32: 1,
    sinh: 1,
    cosh: 1,
    tanh: 1,
  },
  Number: {
    isInteger: 1,
    isNaN: 1,
    isFinite: 1,
    isSafeInteger: 1,
    parseFloat: 1,
    parseInt: 1,
    EPSILON: 1,
  },
  String: { fromCodePoint: 1, raw: 1 },
}

// --- scopes -------------------------------------------------------------

function Scope(parent, node) {
  this.parent = parent
  this.node = node
  this.names = Object.create(null)
}
Scope.prototype.lookup = function (name) {
  var s = this
  while (s) {
    if (s.names[name]) {
      return s
    }
    s = s.parent
  }
  return null
}

// var and function declarations of a function body (not of nested
// functions)
function hoist(body, scope, onDeclare) {
  function visit(node) {
    if (!node || typeof node.type !== "string") {
      return
    }
    switch (node.type) {
      case "FunctionDeclaration":
        scope.names[node.id.name] = true
        if (onDeclare) {
          onDeclare(node.id.name, node.id)
        }
        return
      case "FunctionExpression":
        return
      case "VariableDeclaration":
        node.declarations.forEach(function (d) {
          scope.names[d.id.name] = true
          if (onDeclare) {
            onDeclare(d.id.name, d.id)
          }
          visit(d.init)
        })
        return
    }
    for (var key in node) {
      if (key === "type" || key === "loc" || key === "start" || key === "end") {
        continue
      }
      var v = node[key]
      if (Array.isArray(v)) {
        v.forEach(visit)
      } else if (v && typeof v.type === "string") {
        visit(v)
      }
    }
  }
  body.forEach(visit)
}

// --- 2. duplicates ------------------------------------------------------

// The outer function of the file: its body holds the shared sections
// and the module functions.
var outer = ast.body[1].expression.callee
if (outer.type !== "FunctionExpression") {
  // ;(function () { ... })() parses as a call of a function expression
  outer = ast.body[1].expression.callee
}
var sharedNames = Object.create(null)
var moduleFns = []
outer.body.body.forEach(function (st) {
  if (st.type === "FunctionDeclaration" && /^CS_[a-z]+$/.test(st.id.name)) {
    if (MODULES.indexOf(st.id.name.substring(3)) >= 0) {
      moduleFns.push(st)
    }
  }
})

function declaredAt(list, name, node) {
  var w = where(node.loc.start.line)
  if (list[name]) {
    list[name].push(w)
  } else {
    list[name] = [w]
  }
}

var sharedDecl = Object.create(null)
;(function () {
  var tmp = new Scope(null, outer)
  outer.body.body.forEach(function (st) {
    if (moduleFns.indexOf(st) >= 0) {
      sharedNames[st.id.name] = true
      return
    }
    hoist([st], tmp, function (name, id) {
      sharedNames[name] = true
      declaredAt(sharedDecl, name, id)
    })
  })
})()

function reportDuplicates(decl, _module) {
  Object.keys(decl).forEach(function (name) {
    var list = decl[name]
    if (list.length > 1) {
      list.slice(1).forEach(function (w) {
        report(
          "duplicate",
          w.file,
          w.module,
          w.line,
          name +
            " is declared again (first at line " +
            list[0].line +
            (list[0].file ? ", " + list[0].file : "") +
            ")"
        )
      })
    }
  })
}
reportDuplicates(sharedDecl, "shared")

var moduleDecl = {}
moduleFns.forEach(function (fn) {
  var m = fn.id.name.substring(3)
  var decl = Object.create(null)
  var tmp = new Scope(null, fn)
  hoist(fn.body.body, tmp, function (name, id) {
    declaredAt(decl, name, id)
  })
  moduleDecl[m] = decl
  reportDuplicates(decl, m)
  Object.keys(decl).forEach(function (name) {
    if (name === "DLL_EXPORTS" || name === "DLL_CLASSES") {
      return
    }
    if (sharedNames[name]) {
      var w = decl[name][0]
      var s = sharedDecl[name] ? sharedDecl[name][0] : null
      report(
        "shadow",
        w.file,
        w.module,
        w.line,
        name +
          " hides the shared one" +
          (s ? " (line " + s.line + ", " + s.file + ")" : "")
      )
    }
  })
})

// --- 3 and 4. a walk of all the code ------------------------------------

var undefinedNames = Object.create(null)

function walk(node, scope, parent, ctx) {
  if (!node || typeof node.type !== "string") {
    return
  }
  var s
  switch (node.type) {
    case "FunctionDeclaration":
    case "FunctionExpression":
      if (
        node.type === "FunctionDeclaration" &&
        parent &&
        parent.type !== "Program" &&
        !(parent.type === "BlockStatement" && parent.isFunctionBody)
      ) {
        reportAt(
          "block-function",
          node,
          "function declaration inside a block: " + node.id.name
        )
      }
      s = new Scope(scope, node)
      if (node.type === "FunctionExpression" && node.id) {
        s.names[node.id.name] = true
      }
      s.names.arguments = true
      node.params.forEach(function (p) {
        s.names[p.name] = true
      })
      hoist(node.body.body, s, null)
      node.body.isFunctionBody = true
      walk(node.body, s, node, {
        fnName: node.id ? node.id.name : ctx.fnName,
      })
      return
    case "CatchClause":
      s = new Scope(scope, node)
      s.names[node.param.name] = true
      walk(node.body, s, node, ctx)
      return
    case "Identifier":
      if (!scope.lookup(node.name) && !GLOBALS[node.name]) {
        var w = where(node.loc.start.line)
        var key = w.file + "\u0000" + node.name
        if (!undefinedNames[key]) {
          undefinedNames[key] = true
          counts.undefined = (counts.undefined || 0) + 1
          if (showUndefined) {
            report(
              "undefined-shown",
              w.file,
              w.module,
              w.line,
              node.name + " is not declared"
            )
          }
        }
      }
      return
    case "MemberExpression":
      walk(node.object, scope, node, ctx)
      if (node.computed) {
        walk(node.property, scope, node, ctx)
      } else {
        var p = node.property.name
        if (
          p === "cookie" &&
          ((node.object.type === "Identifier" && node.object.name === "document") ||
            (node.object.type === "MemberExpression" &&
              !node.object.computed &&
              node.object.property.name === "document"))
        ) {
          reportAt("es6", node, "document.cookie is a storage API")
        }
        if (Object.prototype.hasOwnProperty.call(ES6_MEMBERS, p)) {
          reportAt("es6", node, "." + p + " is not ES5 (or not allowed)")
        }
        if (
          node.object.type === "Identifier" &&
          Object.prototype.hasOwnProperty.call(ES6_STATIC, node.object.name)
        ) {
          if (
            Object.prototype.hasOwnProperty.call(ES6_STATIC[node.object.name], p) &&
            ES6_STATIC[node.object.name][p]
          ) {
            reportAt("es6", node, node.object.name + "." + p + " is not ES5")
          }
        }
        if (p === "then" && ctx.fnName !== "Q_WhenDone") {
          reportAt("es6", node, ".then outside Q_WhenDone")
        }
      }
      return
    case "Property":
      if (node.computed) {
        walk(node.key, scope, node, ctx)
      }
      walk(node.value, scope, node, ctx)
      return
    case "LabeledStatement":
      walk(node.body, scope, node, ctx)
      return
    case "BreakStatement":
    case "ContinueStatement":
      return
    case "UpdateExpression":
      if (!(parent && parent.type === "ForStatement" && parent.update === node)) {
        reportAt("style", node, node.operator + " outside the update of a for")
      }
      break
    case "AssignmentExpression":
      if (node.operator === "+=") {
        reportAt("style", node, "+= (write x = x + y)")
      }
      break
    case "VariableDeclarator":
      walk(node.init, scope, node, ctx)
      return
  }
  for (var k in node) {
    if (
      k === "type" ||
      k === "loc" ||
      k === "start" ||
      k === "end" ||
      k === "isFunctionBody"
    ) {
      continue
    }
    var v = node[k]
    if (Array.isArray(v)) {
      for (var i = 0; i < v.length; i++) {
        walk(v[i], scope, node, ctx)
      }
    } else if (v && typeof v.type === "string") {
      walk(v, scope, node, ctx)
    }
  }
}

var top = new Scope(null, ast)
hoist(ast.body, top, null)
walk(ast, top, null, { fnName: null })

if (!quiet) {
  var summary = Object.keys(counts)
    .filter(function (k) {
      return k !== "undefined-shown"
    })
    .map(function (k) {
      return k + " " + counts[k]
    })
    .join(", ")
  // eslint-disable-next-line
  console.log(
    problems +
      " problems reported (" +
      sections.length +
      " sections" +
      (summary ? "; all of them: " + summary : "") +
      ")" +
      (showUndefined ? "" : "; --undefined lists the names not declared")
  )
}
process.exit(problems ? 1 : 0)
