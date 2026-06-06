import os
import json
import re
from datetime import datetime
from flask import Flask, send_from_directory, request, jsonify
from flask_cors import CORS

app = Flask(__name__, static_folder='static', static_url_path='')
CORS(app)

DATA_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'data')
HISTORY_FILE = os.path.join(DATA_DIR, 'history.json')
CASES_FILE = os.path.join(DATA_DIR, 'cases.json')

os.makedirs(DATA_DIR, exist_ok=True)


def _load_json(filepath, default):
    if os.path.exists(filepath):
        try:
            with open(filepath, 'r', encoding='utf-8') as f:
                return json.load(f)
        except (json.JSONDecodeError, IOError):
            return default
    return default


def _save_json(filepath, data):
    with open(filepath, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)


@app.route('/')
def index():
    return send_from_directory('static', 'index.html')


@app.route('/api/history', methods=['GET'])
def get_history():
    history = _load_json(HISTORY_FILE, [])
    return jsonify(history)


@app.route('/api/history', methods=['POST'])
def add_history():
    data = request.get_json()
    pattern = data.get('pattern', '')
    flags = data.get('flags', '')
    if not pattern:
        return jsonify({'error': 'Pattern is required'}), 400
    history = _load_json(HISTORY_FILE, [])
    entry = {
        'id': datetime.now().strftime('%Y%m%d%H%M%S%f'),
        'pattern': pattern,
        'flags': flags,
        'timestamp': datetime.now().strftime('%Y-%m-%d %H:%M:%S')
    }
    history.insert(0, entry)
    history = history[:50]
    _save_json(HISTORY_FILE, history)
    return jsonify(entry)


@app.route('/api/history/<entry_id>', methods=['DELETE'])
def delete_history(entry_id):
    history = _load_json(HISTORY_FILE, [])
    history = [h for h in history if h.get('id') != entry_id]
    _save_json(HISTORY_FILE, history)
    return jsonify({'success': True})


@app.route('/api/history/clear', methods=['POST'])
def clear_history():
    _save_json(HISTORY_FILE, [])
    return jsonify({'success': True})


@app.route('/api/cases', methods=['GET'])
def get_cases():
    cases = _load_json(CASES_FILE, [])
    return jsonify(cases)


@app.route('/api/cases', methods=['POST'])
def add_case():
    data = request.get_json()
    name = data.get('name', '')
    pattern = data.get('pattern', '')
    flags = data.get('flags', '')
    test_text = data.get('test_text', '')
    if not name or not pattern:
        return jsonify({'error': 'Name and pattern are required'}), 400
    cases = _load_json(CASES_FILE, [])
    entry = {
        'id': datetime.now().strftime('%Y%m%d%H%M%S%f'),
        'name': name,
        'pattern': pattern,
        'flags': flags,
        'test_text': test_text,
        'timestamp': datetime.now().strftime('%Y-%m-%d %H:%M:%S')
    }
    cases.insert(0, entry)
    cases = cases[:100]
    _save_json(CASES_FILE, cases)
    return jsonify(entry)


@app.route('/api/cases/<case_id>', methods=['DELETE'])
def delete_case(case_id):
    cases = _load_json(CASES_FILE, [])
    cases = [c for c in cases if c.get('id') != case_id]
    _save_json(CASES_FILE, cases)
    return jsonify({'success': True})


@app.route('/api/explain', methods=['POST'])
def explain_regex():
    data = request.get_json()
    pattern = data.get('pattern', '')
    if not pattern:
        return jsonify({'explanation': ''})
    explanation = _explain_pattern(pattern)
    return jsonify({'explanation': explanation})


def _explain_pattern(pattern):
    tokens = []
    i = 0
    while i < len(pattern):
        c = pattern[i]
        if c == '^':
            tokens.append('`^` 匹配字符串开头')
        elif c == '$':
            tokens.append('`$` 匹配字符串结尾')
        elif c == '.':
            tokens.append('`.` 匹配任意字符（除换行符外）')
        elif c == '*':
            tokens.append('`*` 前一项重复 0 次或多次')
        elif c == '+':
            tokens.append('`+` 前一项重复 1 次或多次')
        elif c == '?':
            tokens.append('`?` 前一项重复 0 次或 1 次（可选）')
        elif c == '|' and i + 1 < len(pattern):
            tokens.append('`|` 或运算，匹配左边或右边')
        elif c == '\\' and i + 1 < len(pattern):
            nc = pattern[i + 1]
            escape_map = {
                'd': '`\\d` 匹配数字 [0-9]',
                'D': '`\\D` 匹配非数字 [^0-9]',
                'w': '`\\w` 匹配单词字符 [a-zA-Z0-9_]',
                'W': '`\\W` 匹配非单词字符',
                's': '`\\s` 匹配空白字符',
                'S': '`\\S` 匹配非空白字符',
                'b': '`\\b` 匹配单词边界',
                'B': '`\\B` 匹配非单词边界',
                'n': '`\\n` 匹配换行符',
                'r': '`\\r` 匹配回车符',
                't': '`\\t` 匹配制表符',
            }
            if nc in escape_map:
                tokens.append(escape_map[nc])
                i += 1
            elif nc == 'u' and i + 5 < len(pattern):
                tokens.append(f'`\\u{pattern[i+2:i+6]}` 匹配 Unicode 字符')
                i += 5
            else:
                tokens.append(f'`\\{nc}` 转义字符，匹配字面量 `{nc}`')
                i += 1
        elif c == '[':
            j = pattern.find(']', i)
            if j != -1:
                cls = pattern[i:j + 1]
                if cls.startswith('[^'):
                    tokens.append(f'`{cls}` 否定字符类，匹配不在其中的任意字符')
                else:
                    tokens.append(f'`{cls}` 字符类，匹配其中的任意一个字符')
                i = j
            else:
                tokens.append('`[` 字符类开始（未闭合）')
        elif c == '(':
            if i + 1 < len(pattern) and pattern[i + 1] == '?':
                if i + 2 < len(pattern) and pattern[i + 2] == ':':
                    tokens.append('`(?:...)` 非捕获分组')
                elif i + 2 < len(pattern) and pattern[i + 2] == '=':
                    tokens.append('`(?=...)` 正向先行断言')
                elif i + 2 < len(pattern) and pattern[i + 2] == '!':
                    tokens.append('`(?!...)` 负向先行断言')
                elif i + 2 < len(pattern) and pattern[i + 2] == '<':
                    if i + 3 < len(pattern) and pattern[i + 3] == '=':
                        tokens.append('`(?<=...)` 正向后行断言')
                    elif i + 3 < len(pattern) and pattern[i + 3] == '!':
                        tokens.append('`(?<!...)` 负向后行断言')
                    else:
                        j = pattern.find('>', i)
                        if j != -1:
                            name = pattern[i + 3:j]
                            tokens.append(f'`(?<{name}>...)` 命名捕获分组 `{name}`')
                            i = j
                else:
                    j = pattern.find('>', i)
                    if j != -1:
                        name = pattern[i + 2:j]
                        tokens.append(f'`(?<{name}>...)` 命名捕获分组 `{name}`')
                        i = j
            else:
                tokens.append('`(...)` 捕获分组')
        elif c == '{':
            j = pattern.find('}', i)
            if j != -1:
                quant = pattern[i:j + 1]
                tokens.append(f'`{quant}` 量词，指定重复次数')
                i = j
            else:
                tokens.append('`{` 量词开始（未闭合）')
        else:
            tokens.append(f'`{c}` 匹配字面量字符 `{c}`')
        i += 1
    return '\n'.join(tokens)


if __name__ == '__main__':
    app.run(host='0.0.0.0', port=5000, debug=True)
