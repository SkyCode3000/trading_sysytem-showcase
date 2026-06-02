import { loader } from '@monaco-editor/react'
import * as monaco from 'monaco-editor/esm/vs/editor/editor.api.js'
import editorWorker from 'monaco-editor/esm/vs/editor/editor.worker?worker'
import jsonWorker from 'monaco-editor/esm/vs/language/json/json.worker?worker'
import 'monaco-editor/esm/vs/language/json/monaco.contribution'
import 'monaco-editor/esm/vs/basic-languages/cpp/cpp.contribution'

type MonacoWorkerLabel = string

type MonacoEnvironment = {
  getWorker: (_workerId: string, label: MonacoWorkerLabel) => Worker
}

const globalScope = self as typeof self & {
  MonacoEnvironment?: MonacoEnvironment
}

globalScope.MonacoEnvironment = {
  getWorker: (_workerId, label) => {
    if (label === 'json') {
      return new jsonWorker()
    }
    return new editorWorker()
  },
}

loader.config({ monaco })
