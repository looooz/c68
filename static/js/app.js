const { createApp, ref, computed, watch, onMounted, nextTick, markRaw } = Vue;
const { ElMessage } = ElementPlus;

const app = createApp({
    setup() {
        const pattern = ref('');
        const testText = ref('');
        const replacePattern = ref('');
        const replaceResult = ref(null);
        const regexError = ref('');
        const matches = ref([]);
        const allGroups = ref([]);
        const hoverMatch = ref(-1);
        const isDark = ref(false);
        const explainDialogVisible = ref(false);
        const explainText = ref('');
        const saveCaseDialogVisible = ref(false);
        const newCaseName = ref('');
        const syntaxTab = ref('meta');
        const history = ref([]);
        const testCases = ref([]);

        const flags = ref({ g: true, i: false, m: false, s: false });

        const flagOptions = [
            { value: 'g', label: 'g 全局' },
            { value: 'i', label: 'i 忽略大小写' },
            { value: 'm', label: 'm 多行' },
            { value: 's', label: 's 点号匹配换行' },
        ];

        const templates = [
            { name: '邮箱', pattern: '^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}$', flags: 'gi' },
            { name: '手机号', pattern: '^1[3-9]\\d{9}$', flags: 'gm' },
            { name: 'URL', pattern: '^https?:\\/\\/[^\\s]+$', flags: 'gm' },
            { name: 'IP地址', pattern: '^((25[0-5]|2[0-4]\\d|1\\d{2}|[1-9]?\\d)\\.){3}(25[0-5]|2[0-4]\\d|1\\d{2}|[1-9]?\\d)$', flags: 'gm' },
            { name: '日期', pattern: '^\\d{4}-\\d{2}-\\d{2}$', flags: 'gm' },
            { name: '中文', pattern: '^[\\u4e00-\\u9fa5]+$', flags: 'gm' },
        ];

        const syntaxMeta = [
            { char: '.', desc: '匹配任意字符（除换行）' },
            { char: '\\d', desc: '数字 [0-9]' },
            { char: '\\D', desc: '非数字 [^0-9]' },
            { char: '\\w', desc: '单词字符 [a-zA-Z0-9_]' },
            { char: '\\W', desc: '非单词字符' },
            { char: '\\s', desc: '空白字符' },
            { char: '\\S', desc: '非空白字符' },
            { char: '\\b', desc: '单词边界' },
            { char: '\\B', desc: '非单词边界' },
            { char: '^', desc: '字符串开头' },
            { char: '$', desc: '字符串结尾' },
            { char: '\\n', desc: '换行符' },
        ];

        const syntaxQuantifier = [
            { char: '*', desc: '0次或多次' },
            { char: '+', desc: '1次或多次' },
            { char: '?', desc: '0次或1次' },
            { char: '{n}', desc: '恰好n次' },
            { char: '{n,}', desc: '至少n次' },
            { char: '{n,m}', desc: 'n到m次' },
            { char: '*?', desc: '懒惰 0次或多次' },
            { char: '+?', desc: '懒惰 1次或多次' },
            { char: '??', desc: '懒惰 0次或1次' },
        ];

        const syntaxCharClass = [
            { char: '[abc]', desc: '字符集合' },
            { char: '[^abc]', desc: '否定字符集合' },
            { char: '[a-z]', desc: '字符范围' },
            { char: '[\\d\\w]', desc: '字符类组合' },
            { char: '[:alpha:]', desc: '字母字符' },
            { char: '[:digit:]', desc: '数字字符' },
            { char: '[:alnum:]', desc: '字母数字字符' },
            { char: '[:space:]', desc: '空白字符' },
        ];

        const syntaxAssertion = [
            { char: '^', desc: '行开头' },
            { char: '$', desc: '行结尾' },
            { char: '\\b', desc: '单词边界' },
            { char: '\\B', desc: '非单词边界' },
            { char: '(?=...)', desc: '正向先行断言' },
            { char: '(?!...)', desc: '负向先行断言' },
            { char: '(?<=...)', desc: '正向后行断言' },
            { char: '(?<!...)', desc: '负向后行断言' },
        ];

        const lineCount = computed(() => {
            if (!testText.value) return 1;
            return testText.value.split('\n').length;
        });

        const flagsStr = computed(() => {
            let s = '';
            if (flags.value.g) s += 'g';
            if (flags.value.i) s += 'i';
            if (flags.value.m) s += 'm';
            if (flags.value.s) s += 's';
            return s;
        });

        const groupTreeData = computed(() => {
            return allGroups.value.map((g, idx) => {
                const children = [];
                if (g.groups && g.groups.length > 0) {
                    g.groups.forEach((gv, gi) => {
                        children.push({
                            label: `分组 ${gi + 1}: ${gv !== undefined ? gv : '(未捕获)'}`,
                            tag: `Group ${gi + 1}`,
                            value: gv !== undefined ? gv : '(未捕获)',
                            type: 'group',
                        });
                    });
                }
                if (g.namedGroups) {
                    Object.entries(g.namedGroups).forEach(([name, val]) => {
                        children.push({
                            label: `${name}: ${val !== undefined ? val : '(未捕获)'}`,
                            tag: name,
                            value: val !== undefined ? val : '(未捕获)',
                            type: 'named',
                        });
                    });
                }
                return {
                    label: `匹配 ${idx + 1}: ${g[0]}`,
                    tag: `Match ${idx + 1}`,
                    value: g[0],
                    type: 'match',
                    children,
                };
            });
        });

        function escapeHtml(text) {
            return text
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;')
                .replace(/'/g, '&#039;');
        }

        const highlightedText = computed(() => {
            if (!testText.value || !pattern.value || matches.value.length === 0) {
                return escapeHtml(testText.value || '');
            }
            const text = testText.value;
            const sorted = [...matches.value].sort((a, b) => a.index - b.index);
            let result = '';
            let lastIdx = 0;
            sorted.forEach((m, idx) => {
                if (m.index < lastIdx) return;
                result += escapeHtml(text.slice(lastIdx, m.index));
                const isHover = hoverMatch.value === idx;
                result += `<span class="match-highlight${isHover ? ' hover-active' : ''}" data-match-idx="${idx}">${escapeHtml(m[0])}</span>`;
                lastIdx = m.index + m[0].length;
            });
            result += escapeHtml(text.slice(lastIdx));
            return result;
        });

        function performMatch() {
            regexError.value = '';
            matches.value = [];
            allGroups.value = [];
            replaceResult.value = null;

            if (!pattern.value || !testText.value) return;

            try {
                const re = new RegExp(pattern.value, flagsStr.value);
                const text = testText.value;
                const result = [];

                if (flags.value.g) {
                    let m;
                    const reCopy = new RegExp(pattern.value, flagsStr.value);
                    while ((m = reCopy.exec(text)) !== null) {
                        const entry = [m[0]];
                        entry.index = m.index;
                        entry.groups = [];
                        entry.namedGroups = {};

                        if (m.length > 1) {
                            for (let i = 1; i < m.length; i++) {
                                entry.groups.push(m[i]);
                            }
                        }
                        if (m.groups) {
                            entry.namedGroups = { ...m.groups };
                        }

                        result.push(entry);

                        if (m[0].length === 0) {
                            reCopy.lastIndex++;
                        }
                        if (result.length > 1000) break;
                    }
                } else {
                    const m = re.exec(text);
                    if (m) {
                        const entry = [m[0]];
                        entry.index = m.index;
                        entry.groups = [];
                        entry.namedGroups = {};

                        if (m.length > 1) {
                            for (let i = 1; i < m.length; i++) {
                                entry.groups.push(m[i]);
                            }
                        }
                        if (m.groups) {
                            entry.namedGroups = { ...m.groups };
                        }
                        result.push(entry);
                    }
                }

                matches.value = result;
                allGroups.value = result;
            } catch (e) {
                regexError.value = e.message;
            }
        }

        function onPatternChange() {
            performMatch();
            if (pattern.value) {
                saveToHistory();
            }
        }

        function onTestTextChange() {
            performMatch();
        }

        function onReplaceChange() {
            if (!pattern.value || !testText.value || matches.value.length === 0) {
                replaceResult.value = null;
                return;
            }
            try {
                const re = new RegExp(pattern.value, flagsStr.value);
                replaceResult.value = testText.value.replace(re, replacePattern.value);
            } catch (e) {
                replaceResult.value = '替换错误: ' + e.message;
            }
        }

        function toggleFlag(flag) {
            flags.value[flag] = !flags.value[flag];
            performMatch();
            if (replacePattern.value) onReplaceChange();
        }

        function applyTemplate(t) {
            pattern.value = t.pattern;
            flags.value = { g: false, i: false, m: false, s: false };
            for (const c of t.flags) {
                if (flags.value.hasOwnProperty(c)) {
                    flags.value[c] = true;
                }
            }
            performMatch();
            saveToHistory();
        }

        function insertSyntax(char) {
            pattern.value += char;
            performMatch();
        }

        function loadSampleText() {
            testText.value = `Hello World! 你好世界！
My email is test@example.com and admin@company.cn
Phone: 13812345678, 15999887766
Website: https://www.example.com
IP Address: 192.168.1.100
Date: 2024-01-15
中文测试：正则表达式测试工具
The quick brown fox jumps over the lazy dog.
Price: \$99.99, \$199.50
ID: ABC-1234, XYZ-5678`;
            performMatch();
        }

        async function copyReplaceResult() {
            if (replaceResult.value === null) return;
            try {
                await navigator.clipboard.writeText(replaceResult.value);
                ElMessage.success('已复制替换结果');
            } catch {
                ElMessage.error('复制失败');
            }
        }

        function toggleTheme() {
            isDark.value = !isDark.value;
            if (isDark.value) {
                document.documentElement.classList.add('dark');
            } else {
                document.documentElement.classList.remove('dark');
            }
            localStorage.setItem('regex-theme', isDark.value ? 'dark' : 'light');
        }

        async function showExplainDialog() {
            if (!pattern.value) {
                explainText.value = '';
                explainDialogVisible.value = true;
                return;
            }
            try {
                const resp = await fetch('/api/explain', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ pattern: pattern.value }),
                });
                const data = await resp.json();
                explainText.value = data.explanation || '无法解析该正则表达式';
            } catch {
                explainText.value = '请求失败，请检查服务器';
            }
            explainDialogVisible.value = true;
        }

        async function saveToHistory() {
            try {
                await fetch('/api/history', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ pattern: pattern.value, flags: flagsStr.value }),
                });
                loadHistory();
            } catch { }
        }

        async function loadHistory() {
            try {
                const resp = await fetch('/api/history');
                history.value = await resp.json();
            } catch { }
        }

        async function deleteHistory(id) {
            try {
                await fetch(`/api/history/${id}`, { method: 'DELETE' });
                loadHistory();
            } catch { }
        }

        async function clearHistory() {
            try {
                await fetch('/api/history/clear', { method: 'POST' });
                history.value = [];
                ElMessage.success('历史已清空');
            } catch { }
        }

        function loadHistoryEntry(h) {
            pattern.value = h.pattern;
            flags.value = { g: false, i: false, m: false, s: false };
            for (const c of h.flags) {
                if (flags.value.hasOwnProperty(c)) {
                    flags.value[c] = true;
                }
            }
            performMatch();
        }

        async function loadCases() {
            try {
                const resp = await fetch('/api/cases');
                testCases.value = await resp.json();
            } catch { }
        }

        async function deleteCase(id) {
            try {
                await fetch(`/api/cases/${id}`, { method: 'DELETE' });
                loadCases();
            } catch { }
        }

        function loadCase(c) {
            pattern.value = c.pattern;
            flags.value = { g: false, i: false, m: false, s: false };
            for (const ch of c.flags) {
                if (flags.value.hasOwnProperty(ch)) {
                    flags.value[ch] = true;
                }
            }
            if (c.test_text) {
                testText.value = c.test_text;
            }
            performMatch();
        }

        function showSaveCaseDialog() {
            newCaseName.value = '';
            saveCaseDialogVisible.value = true;
        }

        async function saveCase() {
            if (!newCaseName.value) {
                ElMessage.warning('请输入用例名称');
                return;
            }
            try {
                await fetch('/api/cases', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        name: newCaseName.value,
                        pattern: pattern.value,
                        flags: flagsStr.value,
                        test_text: testText.value,
                    }),
                });
                saveCaseDialogVisible.value = false;
                ElMessage.success('用例已保存');
                loadCases();
            } catch {
                ElMessage.error('保存失败');
            }
        }

        watch(hoverMatch, () => { });

        watch([pattern, () => flagsStr.value, testText], () => {
            if (replacePattern.value) onReplaceChange();
        });

        onMounted(() => {
            const saved = localStorage.getItem('regex-theme');
            if (saved === 'dark') {
                isDark.value = true;
                document.documentElement.classList.add('dark');
            }
            loadHistory();
            loadCases();
        });

        return {
            pattern, testText, replacePattern, replaceResult,
            regexError, matches, allGroups, hoverMatch,
            isDark, explainDialogVisible, explainText,
            saveCaseDialogVisible, newCaseName, syntaxTab,
            history, testCases, flags, flagOptions, templates,
            syntaxMeta, syntaxQuantifier, syntaxCharClass, syntaxAssertion,
            lineCount, flagsStr, groupTreeData, highlightedText,
            onPatternChange, onTestTextChange, onReplaceChange,
            toggleFlag, applyTemplate, insertSyntax,
            loadSampleText, copyReplaceResult, toggleTheme,
            showExplainDialog, loadHistoryEntry, deleteHistory,
            clearHistory, loadCase, deleteCase,
            showSaveCaseDialog, saveCase,
            InfoFilled: markRaw(ElementPlusIconsVue.InfoFilled),
            Sunny: markRaw(ElementPlusIconsVue.Sunny),
            Moon: markRaw(ElementPlusIconsVue.Moon),
            Delete: markRaw(ElementPlusIconsVue.Delete),
        };
    },
});

for (const [key, component] of Object.entries(ElementPlusIconsVue)) {
    app.component(key, component);
}

app.use(ElementPlus);
app.mount('#app');
