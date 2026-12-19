import type { Question } from "./types";

export const PYTHON_DS_QUESTIONS: Question[] = [
  {
    id: "py-fundamentals",
    topic: "python-ds",
    subtopic: "Python Fundamentals",
    level: "basic",
    mustKnow: true,
    question: "How do Python's core data structures (`list`, `tuple`, `dict`, `set`) differ?",
    answer:
      "- **`list`**: mutable, ordered, dynamic array (`O(1)` append/index, `O(n)` membership).\n- **`tuple`**: immutable, ordered, hashable if elements are hashable (great for fixed records/dict keys).\n- **`dict`**: insertion-ordered hash map (`O(1)` average lookup).\n- **`set`**: mutable collection of unique hashable items (`O(1)` membership & set algebra).",
    language: "python",
    code: `nums = [1, 2, 2, 3]
unique = set(nums)            # {1, 2, 3}
point = (10.5, 20.0)          # immutable tuple
scores = {"alice": 95, "bob": 88}
squared = {k: v ** 2 for k, v in enumerate(unique)}`,
    useCases: ["Deduplicating records with `set`, fast lookup maps with `dict`, immutable coordinates with `tuple`"],
    commonMistakes: ["Using a mutable `list` as a default function argument (`def f(x=[]):`)—mutates across calls!"],
    prosCons: {
      pros: ["Expressive comprehensions and O(1) hash lookups"],
      cons: ["Dynamic typing can hide key/type errors unless type hints are used"],
    },
    bestPractices: ["Always use `None` as default instead of `[]` or `{}` (`def f(items=None): items = items or []`)."],
    exercises: ["Write a dict comprehension inverting `{ 'a': 1, 'b': 2 }` to `{ 1: 'a', 2: 'b' }`."],
    revisionNotes: ["List = mutable seq; Tuple = immutable seq; Dict = O(1) KV; Set = O(1) unique."],
    tags: ["python", "data-types", "list", "dict", "set"],
  },
  {
    id: "py-functions-oop",
    topic: "python-ds",
    subtopic: "Functions & OOP",
    level: "basic",
    question: "How do `*args`, `**kwargs`, and Python dataclasses/OOP work?",
    answer:
      "`*args` captures extra positional arguments as a `tuple`, and `**kwargs` captures extra keyword arguments as a `dict`. For structured data classes, `@dataclass` auto-generates `__init__`, `__repr__`, and `__eq__` cleanly without boilerplate.",
    language: "python",
    code: `from dataclasses import dataclass

@dataclass(frozen=True)
class ModelConfig:
    name: str
    lr: float = 0.001

def log_event(event: str, *tags: str, **meta: object) -> None:
    print(event, tags, meta)`,
    useCases: ["Wrapper functions, ML experiment configs, clean domain models"],
    commonMistakes: ["Putting mutable lists in `@dataclass` without `field(default_factory=list)`"],
    prosCons: {
      pros: ["Clean concise classes with `frozen=True` immutability"],
      cons: ["`dataclass` does not validate runtime types by itself (use Pydantic for external inputs)"],
    },
    bestPractices: ["Use `@dataclass(frozen=True)` for value objects and `field(default_factory=...)` for mutable fields."],
    exercises: ["Create a frozen `DatasetSpec` dataclass with `name`, `rows`, and default empty `columns` list."],
    revisionNotes: ["`*args` → tuple; `**kwargs` → dict; `@dataclass` removes `__init__` boilerplate."],
    tags: ["python", "oop", "dataclass", "functions"],
  },
  {
    id: "py-decorators",
    topic: "python-ds",
    subtopic: "Advanced Python",
    level: "intermediate",
    mustKnow: true,
    question: "How do Python Decorators work and why should you use `@functools.wraps`?",
    answer:
      "A **decorator** is a higher-order function that wraps another function to add cross-cutting behavior (timing, retries, auth, caching) without changing its body. Using `@functools.wraps(fn)` preserves the original function's `__name__`, `__doc__`, and type metadata.",
    language: "python",
    code: `import functools, time

def timed(fn):
    @functools.wraps(fn)
    def wrapper(*args, **kwargs):
        t0 = time.perf_counter()
        try:
            return fn(*args, **kwargs)
        finally:
            print(f"{fn.__name__} took {(time.perf_counter()-t0)*1000:.2f}ms")
    return wrapper

@timed
def compute(): return sum(range(100_000))`,
    useCases: ["Profiling, `@lru_cache`, FastAPI/Flask route registration, retry policies"],
    commonMistakes: ["Omitting `@functools.wraps(fn)`, which breaks FastAPI/pytest introspection and docstrings"],
    prosCons: {
      pros: ["Clean cross-cutting reuse"],
      cons: ["Stacking many decorators can obscure call traces"],
    },
    bestPractices: ["Always apply `@functools.wraps(fn)` inside every custom decorator."],
    exercises: ["Write a `@retry(times=3)` decorator using `functools.wraps`."],
    revisionNotes: ["`@dec def f()` == `f = dec(f)`. Always use `@functools.wraps`."],
    tags: ["python", "decorators", "functools"],
  },
  {
    id: "py-generators-iterators",
    topic: "python-ds",
    subtopic: "Advanced Python",
    level: "intermediate",
    mustKnow: true,
    question: "What is the difference between Iterators and Generators (`yield`), and why use them for big data?",
    answer:
      "An **Iterator** implements `__iter__()` and `__next__()`. A **Generator** is a function using `yield` that produces items **lazily one at a time**, keeping only the current item in RAM instead of allocating a giant list—critical when streaming gigabyte CSVs/logs.",
    language: "python",
    code: `def read_errors(path: str):
    with open(path, encoding="utf-8") as f:
        for line in f:
            if "ERROR" in line:
                yield line.strip()

# Processes a 10 GB log file with O(1) memory:
for err in read_errors("app.log"):
    process(err)`,
    useCases: ["Streaming large files, ETL pipelines, infinite sequences, batching ML training samples"],
    commonMistakes: ["Trying to iterate a generator twice (generators are single-pass and exhaust after completion)"],
    prosCons: {
      pros: ["O(1) memory footprint on huge streams"],
      cons: ["Single-pass; cannot index `gen[5]` or call `len(gen)`"],
    },
    bestPractices: ["Use generator expressions `(x*2 for x in rows)` instead of `[x*2 for x in rows]` when feeding `sum()`/`any()`."],
    exercises: ["Write a `batched(iterable, size)` generator yielding chunks of `size`."],
    revisionNotes: ["`yield` pauses function state; O(1) memory; exhausted after one iteration."],
    tags: ["python", "generators", "iterators", "yield"],
  },
  {
    id: "py-exceptions-files",
    topic: "python-ds",
    subtopic: "Exceptions & Files",
    level: "basic",
    question: "How do Context Managers (`with`) and Exception Handling work cleanly in Python?",
    answer:
      "`with` guarantees deterministic cleanup (`__exit__`)—closing files, DB connections, or locks even when exceptions occur. Catch **specific** exceptions (`except FileNotFoundError:`), use `else` for code that runs only if `try` succeeded, and `finally` for cleanup.",
    language: "python",
    code: `from pathlib import Path
import json

try:
    data = json.loads(Path("config.json").read_text(encoding="utf-8"))
except FileNotFoundError:
    data = {}
except json.JSONDecodeError as err:
    raise ValueError(f"Bad config JSON at line {err.lineno}") from err`,
    useCases: ["File I/O, DB transactions, temporary directories, locking"],
    commonMistakes: ["Writing bare `except:` which swallows `KeyboardInterrupt` and `SystemExit`"],
    prosCons: {
      pros: ["Zero leaked file handles; explicit error chaining with `raise ... from err`"],
      cons: ["Over-broad `except Exception:` hides bugs"],
    },
    bestPractices: ["Use `pathlib.Path` + `with open(..., encoding='utf-8')` and narrow `except` clauses."],
    exercises: ["Write a custom context manager using `@contextlib.contextmanager`."],
    revisionNotes: ["`with` = deterministic cleanup; `raise NewErr from orig` preserves traceback."],
    tags: ["python", "exceptions", "context-manager", "files"],
  },
  {
    id: "py-venv-packages",
    topic: "python-ds",
    subtopic: "Tooling & Environments",
    level: "basic",
    question: "Why use Virtual Environments (`venv` / `uv`) and pinned dependencies?",
    answer:
      "A **virtual environment** isolates a project's Python interpreter and packages from the global OS Python so Project A (`pydantic==1.x`) doesn't break Project B (`pydantic==2.x`). Modern workflows use `python -m venv .venv` or ultra-fast `uv` with pinned `requirements.txt` / `pyproject.toml` lockfiles.",
    language: "bash",
    code: `python -m venv .venv
.venv\\Scripts\\Activate.ps1   # Windows PowerShell
pip install -r requirements.txt
pip freeze > requirements.lock.txt`,
    useCases: ["Reproducible ML notebooks, Docker builds, CI/CD pipelines"],
    commonMistakes: ["Installing project dependencies globally (`sudo pip install`) or forgetting to activate `.venv`"],
    prosCons: {
      pros: ["Reproducible builds across dev and prod"],
      cons: ["Extra setup step if IDE interpreter isn't pointed to `.venv`"],
    },
    bestPractices: ["Commit `pyproject.toml` / `requirements.txt` and gitignore `.venv/`."],
    exercises: ["Generate a clean `requirements.txt` in DevHelper's Advanced Dev Toolkit."],
    revisionNotes: ["Always isolate with `.venv` or `uv` and pin versions for production."],
    tags: ["python", "venv", "pip", "uv", "packaging"],
  },
  {
    id: "py-asyncio",
    topic: "python-ds",
    subtopic: "Concurrency",
    level: "intermediate",
    question: "When should you use `asyncio` vs `threading` vs `multiprocessing` in Python?",
    answer:
      "Because CPython's **GIL** lets only one thread execute Python bytecode at a time: use **`asyncio`** for high-concurrency network/API I/O (thousands of sockets on one thread), **`threading`** for blocking I/O libraries without async support, and **`multiprocessing`** (or C extensions like NumPy) for CPU-bound parallelism.",
    language: "python",
    code: `import asyncio, httpx

async def fetch_all(urls: list[str]):
    async with httpx.AsyncClient(timeout=5.0) as client:
        tasks = [client.get(u) for u in urls]
        return await asyncio.gather(*tasks)`,
    useCases: ["Async FastAPI endpoints, parallel LLM/API calls, web scrapers"],
    commonMistakes: ["Calling blocking `time.sleep()` or `requests.get()` inside an `async def` (freezes the entire event loop!)"],
    prosCons: {
      pros: ["Scales to thousands of concurrent I/O operations with tiny memory overhead"],
      cons: ["One accidental blocking call stalls all coroutines on that loop"],
    },
    bestPractices: ["Use `httpx.AsyncClient` and `asyncio.gather` / `TaskGroup` for concurrent async I/O."],
    exercises: ["Convert a sequential `requests.get` loop into concurrent `asyncio.gather` with `httpx`."],
    revisionNotes: ["High I/O → `asyncio`; Blocking I/O → threads; CPU-heavy Python → `multiprocessing` / NumPy."],
    tags: ["python", "asyncio", "gil", "concurrency"],
  },
  {
    id: "py-typehints-pydantic",
    topic: "python-ds",
    subtopic: "APIs & Validation",
    level: "intermediate",
    mustKnow: true,
    question: "How do Type Hints and Pydantic v2 models provide runtime validation?",
    answer:
      "Python type hints (`str`, `int | None`, `list[float]`) are checked statically by `mypy`/`pyright`, not enforced at runtime. **Pydantic v2** (backed by Rust `pydantic-core`) uses those exact type hints to **parse, coerce, and validate** JSON payloads at runtime—raising detailed field errors automatically.",
    language: "python",
    code: `from pydantic import BaseModel, Field, EmailStr

class CreateUser(BaseModel):
    email: EmailStr
    age: int = Field(ge=18, le=120)
    tags: list[str] = []

user = CreateUser.model_validate_json('{"email":"a@b.com","age":"25"}') # age coerced to int 25`,
    useCases: ["FastAPI request/response schemas, LLM structured output parsing, config validation"],
    commonMistakes: ["Mutating Pydantic v1 `.dict()`/`.parse_obj()` syntax in v2 (use `.model_dump()` and `.model_validate()`)"],
    prosCons: {
      pros: ["Fast Rust validation, clear error messages, auto-generates OpenAPI JSON Schema"],
      cons: ["Slightly slower than raw dict access for millions of tiny inner objects"],
    },
    bestPractices: ["Use Pydantic `BaseSettings` for `.env` validation and `BaseModel` at all API/LLM boundaries."],
    exercises: ["Generate a Pydantic v2 model from JSON using DevHelper's Python Tools."],
    revisionNotes: ["Type hints = static checks; Pydantic v2 = fast Rust runtime validation + OpenAPI schema."],
    tags: ["python", "pydantic", "type-hints", "validation"],
  },
  {
    id: "py-fastapi-flask",
    topic: "python-ds",
    subtopic: "REST APIs",
    level: "intermediate",
    mustKnow: true,
    question: "Compare Flask vs FastAPI for building Python REST APIs and ML inference services.",
    answer:
      "**Flask** is a minimalist synchronous WSGI micro-framework—great for simple internal tools and Jinja apps. **FastAPI** is an async-native ASGI framework built on Starlette + Pydantic: it validates requests/responses from type hints, generates interactive Swagger/OpenAPI docs automatically, and excels at concurrent I/O and ML/LLM microservices.",
    language: "python",
    code: `from fastapi import FastAPI
from pydantic import BaseModel

app = FastAPI()

class PredictIn(BaseModel):
    features: list[float]

@app.post("/predict")
async def predict(body: PredictIn):
    return {"score": sum(body.features) / max(1, len(body.features))}`,
    useCases: ["ML model serving, RAG microservices, async REST backends"],
    commonMistakes: ["Defining CPU-heavy ML inference in `async def` instead of `def` (FastAPI runs sync `def` routes in a threadpool!)"],
    prosCons: {
      pros: ["FastAPI: auto OpenAPI, Pydantic validation, async; Flask: dead-simple & huge plugin history"],
      cons: ["FastAPI requires understanding sync vs async route threadpool behavior"],
    },
    bestPractices: ["Use `async def` for async I/O (`httpx`, `asyncpg`) and plain `def` for sync CPU/blocking ML inference in FastAPI."],
    exercises: ["Generate both Flask and FastAPI boilerplates in DevHelper's Python Tools."],
    revisionNotes: ["FastAPI = ASGI + Pydantic + Auto OpenAPI; use `def` for blocking ML code, `async def` for async I/O."],
    tags: ["fastapi", "flask", "rest-api", "python"],
  },
  {
    id: "py-requests",
    topic: "python-ds",
    subtopic: "REST APIs",
    level: "basic",
    question: "What are best practices when calling external APIs with Python `requests` / `httpx`?",
    answer:
      "Always pass an explicit **`timeout`** (without it, `requests.get()` can hang forever!), reuse a **`Session`** (or `httpx.Client`) for TCP/TLS connection pooling, call `resp.raise_for_status()` to catch 4xx/5xx errors, and use retries with backoff for transient 429/503 responses.",
    language: "python",
    code: `import requests

with requests.Session() as s:
    r = s.get("https://api.example.com/items", params={"limit": 10}, timeout=(3.0, 10.0))
    r.raise_for_status()
    items = r.json()`,
    useCases: ["Data ingestion scripts, webhook clients, ETL API sync"],
    commonMistakes: ["Calling `requests.get(url)` without `timeout=` in production workers"],
    prosCons: {
      pros: ["Connection pooling via `Session` cuts TLS handshake overhead dramatically"],
      cons: ["`requests` is sync-only (use `httpx` for async)"],
    },
    bestPractices: ["Always set `timeout=(connect, read)` and reuse `Session`."],
    exercises: ["Write a helper with `requests.Session` + `HTTPAdapter(max_retries=...)`."],
    revisionNotes: ["Always set `timeout=`; always reuse `Session`; always `raise_for_status()`."],
    tags: ["requests", "httpx", "http", "python"],
  },
  {
    id: "ds-numpy",
    topic: "python-ds",
    subtopic: "NumPy & SciPy",
    level: "basic",
    mustKnow: true,
    question: "Why is NumPy dramatically faster than Python lists for numerical computing?",
    answer:
      "Python lists store pointers to boxed heap objects and loop in interpreted Python. **NumPy `ndarray`** stores homogeneous typed numbers (`float64`, `int32`) in **contiguous memory**, executing **vectorized** operations and **broadcasting** directly in compiled C/BLAS/SIMD loops—often 50x–100x faster.",
    language: "python",
    code: `import numpy as np

x = np.array([[1.0, 2.0, 3.0], [4.0, 5.0, 6.0]])
z_scores = (x - x.mean(axis=0)) / x.std(axis=0)  # vectorized + broadcasting
print(z_scores.shape, z_scores.dtype)`,
    useCases: ["Matrix math, feature scaling, image/signal arrays, cosine similarity"],
    commonMistakes: ["Writing Python `for` loops over `ndarray` elements instead of vectorized expressions"],
    prosCons: {
      pros: ["Contiguous C memory layout, broadcasting, rich linear algebra (`np.linalg`)"],
      cons: ["Fixed homogeneous dtype per array; resizing requires reallocation"],
    },
    bestPractices: ["Vectorize math operations and specify `dtype=np.float32` for large embedding matrices to halve RAM."],
    exercises: ["Standardize a 2D NumPy matrix column-wise without using any `for` loop."],
    revisionNotes: ["NumPy = contiguous typed array + C/SIMD vectorization + broadcasting."],
    tags: ["numpy", "vectorization", "broadcasting", "data-science"],
  },
  {
    id: "ds-pandas-cleaning",
    topic: "python-ds",
    subtopic: "Pandas & Data Cleaning",
    level: "intermediate",
    mustKnow: true,
    question: "How do you clean, filter, group, and merge datasets cleanly in Pandas?",
    answer:
      "**Pandas** provides `DataFrame` (2D labeled table) built on NumPy. Common workflow: inspect (`info()`, `describe()`, `isna().sum()`), clean missing/duplicate values (`fillna`, `dropna`, `drop_duplicates`), filter with boolean masks, aggregate with `groupby().agg()`, and combine tables with `pd.merge()`.",
    language: "python",
    code: `import pandas as pd

df = pd.DataFrame({
    "dept": ["eng", "eng", "sales", "sales"],
    "salary": [120_000, None, 90_000, 95_000],
})
df["salary"] = df["salary"].fillna(df.groupby("dept")["salary"].transform("median"))
summary = df.groupby("dept", as_index=False).agg(avg_sal=("salary", "mean"), headcount=("salary", "count"))
print(summary)`,
    useCases: ["Tabular ETL, CSV/Parquet processing, feature preparation, financial reporting"],
    commonMistakes: ["Using `df.iterrows()` (slow!) instead of vectorized `.str`/`.dt`/arithmetic operations", "Ignoring `SettingWithCopyWarning`"],
    prosCons: {
      pros: ["Rich indexing, time-series resampling, CSV/Excel/Parquet/SQL I/O"],
      cons: ["High memory footprint (2–5x raw data); consider Polars/DuckDB for multi-GB datasets"],
    },
    bestPractices: ["Chain `.assign()`/`.loc[]` cleanly, parse datetimes with `pd.to_datetime`, and prefer Parquet over CSV."],
    exercises: ["Group a sales DataFrame by `region` and compute total revenue + 95th percentile order size."],
    revisionNotes: ["`isna().sum()` → `fillna`/`dropna` → boolean mask → `groupby().agg()` → `merge()`."],
    tags: ["pandas", "data-cleaning", "groupby", "etl"],
  },
  {
    id: "ds-eda",
    topic: "python-ds",
    subtopic: "EDA & Preprocessing",
    level: "basic",
    question: "What are the key steps of Exploratory Data Analysis (EDA) before modeling?",
    answer:
      "**EDA** uncovers schema issues, outliers, class imbalance, and relationships before training:\n1. Shape, dtypes, memory (`df.info()`).\n2. Missingness & duplicates (`isna().mean()`, `duplicated().sum()`).\n3. Univariate distributions (mean vs median, skewness, IQR/outliers).\n4. Bivariate correlations & target leakage checks (`corr()`, group comparisons).",
    language: "python",
    code: `def quick_eda(df):
    print("Shape:", df.shape)
    print("Missing %:\\n", (df.isna().mean() * 100).round(2))
    print("Duplicates:", df.duplicated().sum())
    print(df.describe(include="all").T[["count", "mean", "50%", "max"]])`,
    useCases: ["Every ML and analytics project before feature engineering"],
    commonMistakes: ["Jumping straight to `model.fit()` without noticing 40% nulls, ID leakage, or skewed targets"],
    prosCons: {
      pros: ["Catches data quality bugs and target leakage early"],
      cons: ["Can mislead if done on test data (always explore training split only!)"],
    },
    bestPractices: ["Split train/test **before** deep EDA and scaling to prevent data leakage."],
    exercises: ["Write a 10-line `quick_eda` check on a sample Pandas DataFrame."],
    revisionNotes: ["Split first → inspect shape/types/nulls/duplicates/distributions/correlations."],
    tags: ["eda", "data-science", "preprocessing"],
  },
  {
    id: "ds-visualization",
    topic: "python-ds",
    subtopic: "Data Visualization",
    level: "basic",
    question: "How do Matplotlib and Seaborn complement each other for data visualization?",
    answer:
      "**Matplotlib** is the low-level Python plotting engine giving full control over figures, axes, annotations, and exports. **Seaborn** sits on top of Matplotlib with concise statistical plots (`histplot`, `boxplot`, `heatmap`, `pairplot`) that work directly with Pandas DataFrames.",
    language: "python",
    code: `import seaborn as sns
import matplotlib.pyplot as plt

fig, ax = plt.subplots(figsize=(7, 4))
sns.boxplot(data=df, x="segment", y="spend", ax=ax)
ax.set_title("Customer Spend by Segment")
plt.tight_layout()
plt.savefig("spend_by_segment.png", dpi=150)`,
    useCases: ["Distribution inspection, correlation heatmaps, model residual plots, executive charts"],
    commonMistakes: ["Using pie charts for many categories or omitting axis units/titles"],
    prosCons: {
      pros: ["Publication-quality static charts integrated with Jupyter"],
      cons: ["Static by default (use Plotly/Altair when hover interactivity is needed)"],
    },
    bestPractices: ["Use histogram/KDE for distributions, boxplot/violin for group spread, scatter/regplot for numeric pairs, heatmap for correlations."],
    exercises: ["Plot a correlation heatmap with `sns.heatmap(df.corr(numeric_only=True), annot=True)`."],
    revisionNotes: ["Matplotlib = fine-grained canvas; Seaborn = statistical DataFrame grammar."],
    tags: ["matplotlib", "seaborn", "visualization", "jupyter"],
  },
  {
    id: "ds-preprocessing-leakage",
    topic: "python-ds",
    subtopic: "EDA & Preprocessing",
    level: "intermediate",
    mustKnow: true,
    question: "How do you prevent Data Leakage during preprocessing (`StandardScaler`, `OneHotEncoder`, `Pipeline`)?",
    answer:
      "**Data leakage** occurs when information from the validation/test set leaks into training—such as fitting `StandardScaler()` or imputing medians on the full dataset before splitting. Always wrap scalers, encoders, and models inside a Scikit-learn **`Pipeline` + `ColumnTransformer`**, calling `.fit()` **only** on training data.",
    language: "python",
    code: `from sklearn.compose import ColumnTransformer
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler, OneHotEncoder
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression

prep = ColumnTransformer([
    ("num", Pipeline([("imp", SimpleImputer(strategy="median")), ("sc", StandardScaler())]), ["age", "income"]),
    ("cat", OneHotEncoder(handle_unknown="ignore"), ["plan"]),
])
clf = Pipeline([("prep", prep), ("model", LogisticRegression())])
clf.fit(X_train, y_train)`,
    useCases: ["All tabular ML training & inference pipelines"],
    commonMistakes: ["Calling `scaler.fit_transform(X)` before `train_test_split(X, y)`"],
    prosCons: {
      pros: ["Zero train/test leakage and single deployable artifact via `joblib`"],
      cons: ["Requires consistent column names at inference time"],
    },
    bestPractices: ["Always use `ColumnTransformer` + `Pipeline` + `handle_unknown='ignore'`."],
    exercises: ["Build a `Pipeline` combining `SimpleImputer`, `StandardScaler`, and `RandomForestClassifier`."],
    revisionNotes: ["Never `.fit()` preprocessors on test data. `Pipeline` guarantees leak-free CV and serving."],
    tags: ["scikit-learn", "pipeline", "data-leakage", "preprocessing"],
  },
  {
    id: "ds-stats-probability",
    topic: "python-ds",
    subtopic: "Statistics & Probability",
    level: "intermediate",
    question: "Explain Mean vs Median, Variance/StdDev, p-value, and Bayes' Theorem intuitively.",
    answer:
      "- **Mean vs Median**: Mean is sensitive to extreme outliers (income, latency); Median (50th percentile) is robust to skew.\n- **Std Dev ($\sigma$)**: average spread around the mean.\n- **p-value**: probability of observing data at least this extreme *assuming the null hypothesis is true* (NOT the probability that the null is true!).\n- **Bayes' Theorem**: $P(A|B) = \\frac{P(B|A)P(A)}{P(B)}$ updates prior belief with new evidence.",
    language: "python",
    code: `from scipy import stats
# Two-sample Welch's t-test for A/B conversion experiment
t_stat, p_val = stats.ttest_ind(control_group, variant_group, equal_var=False)
print(f"t={t_stat:.3f}, p={p_val:.4f}")`,
    useCases: ["A/B testing, anomaly detection, precision/false-positive reasoning"],
    commonMistakes: ["Stopping an A/B test early the moment `p < 0.05` (peeking inflates false positives!)"],
    prosCons: {
      pros: ["Rigorous decision making under uncertainty"],
      cons: ["Statistical significance (`p < 0.05`) doesn't guarantee practical business significance"],
    },
    bestPractices: ["Pre-commit A/B sample sizes, inspect effect size + confidence intervals, and report percentiles (P50/P95/P99) for skewed metrics."],
    exercises: ["Run `scipy.stats.ttest_ind` on two synthetic normal samples and inspect the p-value."],
    revisionNotes: ["Skewed data → Median/IQR/P95; A/B test → power + effect size + p-value."],
    tags: ["statistics", "probability", "scipy", "ab-testing"],
  },
  {
    id: "ds-regression",
    topic: "python-ds",
    subtopic: "Machine Learning",
    level: "intermediate",
    question: "Compare Linear Regression, Ridge (L2), Lasso (L1), and Tree Regressors.",
    answer:
      "- **Linear Regression**: fits $y = w^Tx + b$ minimizing MSE; interpretable but sensitive to collinearity and outliers.\n- **Ridge (L2)**: adds $\\lambda \\sum w_i^2$ penalty—shrinks correlated weights smoothly.\n- **Lasso (L1)**: adds $\\lambda \\sum |w_i|$—drives weak feature weights to exact zero (automatic feature selection).\n- **Random Forest / Gradient Boosting (XGBoost/LightGBM)**: capture non-linear interactions without feature scaling.",
    language: "python",
    code: `from sklearn.linear_model import Ridge
from sklearn.metrics import root_mean_squared_error, r2_score

model = Ridge(alpha=1.0).fit(X_train, y_train)
preds = model.predict(X_test)
print("RMSE:", root_mean_squared_error(y_test, preds), "R2:", r2_score(y_test, preds))`,
    useCases: ["Price prediction, demand forecasting, latency estimation"],
    commonMistakes: ["Evaluating regression solely on R² without inspecting RMSE/MAE in real units or residual plots"],
    prosCons: {
      pros: ["Linear/Ridge: fast & interpretable; GBDTs: top accuracy on tabular data"],
      cons: ["Tree models cannot extrapolate linear trends outside training range"],
    },
    bestPractices: ["Use Ridge/Lasso as a fast baseline, then compare against HistGradientBoosting / XGBoost."],
    exercises: ["Compare `MAE`, `RMSE`, and `R²` on a synthetic housing regression split."],
    revisionNotes: ["L2 (Ridge) shrinks weights; L1 (Lasso) zeroes weights; RMSE penalizes big errors more than MAE."],
    tags: ["regression", "ridge", "lasso", "scikit-learn"],
  },
  {
    id: "ds-classification",
    topic: "python-ds",
    subtopic: "Machine Learning",
    level: "intermediate",
    mustKnow: true,
    question: "Why is Accuracy misleading for imbalanced Classification, and how do Precision, Recall, F1, and ROC-AUC work?",
    answer:
      "If 99% of transactions are legitimate, predicting 'legit' every time yields **99% accuracy** while catching 0% of fraud! Use:\n- **Precision**: $\\frac{TP}{TP+FP}$ (when you flag positive, how often are you right?).\n- **Recall**: $\\frac{TP}{TP+FN}$ (what fraction of actual positives did you catch?).\n- **F1**: harmonic mean of Precision & Recall.\n- **PR-AUC / ROC-AUC**: ranking quality across thresholds.",
    language: "python",
    code: `from sklearn.metrics import classification_report, roc_auc_score
print(classification_report(y_test, y_pred))
print("ROC-AUC:", roc_auc_score(y_test, y_proba))`,
    useCases: ["Fraud detection, medical screening, churn prediction"],
    commonMistakes: ["Using default `0.5` probability threshold without tuning threshold for business cost (FP vs FN)"],
    prosCons: {
      pros: ["Precision/Recall align directly with business cost of false alarms vs missed detections"],
      cons: ["ROC-AUC can look overly optimistic under extreme class imbalance (prefer PR-AUC)"],
    },
    bestPractices: ["Inspect confusion matrix, use `class_weight='balanced'`, and tune the decision threshold on validation data."],
    exercises: ["Compute Precision, Recall, and F1 for a confusion matrix with TP=8, FP=2, FN=12, TN=978."],
    revisionNotes: ["Imbalanced data → never trust Accuracy alone; use PR-AUC, Precision, Recall, F1."],
    tags: ["classification", "precision", "recall", "f1", "roc-auc"],
  },
  {
    id: "ds-clustering",
    topic: "python-ds",
    subtopic: "Unsupervised Learning",
    level: "intermediate",
    question: "Compare K-Means vs DBSCAN clustering and how to choose `k`.",
    answer:
      "**K-Means** partitions points into $k$ spherical clusters by minimizing within-cluster variance—fast, requires choosing $k$ (via **Elbow method** or **Silhouette score**), and requires feature scaling. **DBSCAN** groups dense regions (`eps`, `min_samples`), handles arbitrary non-spherical shapes, finds noise/outliers automatically, and doesn't require $k$.",
    language: "python",
    code: `from sklearn.cluster import KMeans
from sklearn.metrics import silhouette_score

km = KMeans(n_clusters=4, n_init="auto", random_state=42).fit(X_scaled)
print("Silhouette:", silhouette_score(X_scaled, km.labels_))`,
    useCases: ["Customer segmentation, anomaly detection, embedding topic grouping"],
    commonMistakes: ["Running K-Means on unscaled features (large-scale columns like income dominate Euclidean distance)"],
    prosCons: {
      pros: ["K-Means: fast & scales to large data; DBSCAN: finds arbitrary shapes + noise"],
      cons: ["K-Means struggles with varying densities/shapes; DBSCAN struggles in very high dimensions"],
    },
    bestPractices: ["Always standardize features (`StandardScaler`) before distance-based clustering."],
    exercises: ["Compute Silhouette scores for `k = 2..6` and pick the highest."],
    revisionNotes: ["Scale first! K-Means = spherical + fixed k; DBSCAN = density-based + outlier detection."],
    tags: ["clustering", "kmeans", "dbscan", "unsupervised"],
  },
  {
    id: "ds-bias-variance",
    topic: "python-ds",
    subtopic: "ML Fundamentals",
    level: "basic",
    mustKnow: true,
    question: "Explain Overfitting, Underfitting, Bias-Variance Trade-off, and Cross-Validation.",
    answer:
      "- **Underfitting (High Bias)**: model is too simple and misses signal on both train and test sets.\n- **Overfitting (High Variance)**: model memorizes noise—great train score, poor test score.\n- **k-Fold Cross-Validation** splits training data into $k$ folds, evaluating across all folds for a reliable variance-reduced estimate.",
    language: "python",
    code: `from sklearn.model_selection import cross_val_score, StratifiedKFold

cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
scores = cross_val_score(pipeline, X_train, y_train, cv=cv, scoring="f1")
print(f"CV F1: {scores.mean():.3f} ± {scores.std():.3f}")`,
    useCases: ["Model selection, hyperparameter tuning, detecting overfitting"],
    commonMistakes: ["Doing hyperparameter tuning on the final test set (leaks test set into model choice)"],
    prosCons: {
      pros: ["StratifiedKFold preserves class balance across folds"],
      cons: ["$k$-fold multiplies training time by $k$"],
    },
    bestPractices: ["Keep a pristine holdout test set untouched until final evaluation; use CV + GridSearch/Optuna on train."],
    exercises: ["Compare train vs CV score of a `DecisionTreeClassifier(max_depth=None)` vs `max_depth=5`."],
    revisionNotes: ["High Bias = underfit; High Variance = overfit; Use StratifiedKFold CV inside a Pipeline."],
    tags: ["bias-variance", "overfitting", "cross-validation", "ml"],
  },
  {
    id: "ds-feature-engineering",
    topic: "python-ds",
    subtopic: "Feature Engineering",
    level: "intermediate",
    question: "What are practical Feature Engineering techniques for tabular and time-series data?",
    answer:
      "Strong features often beat complex models:\n- **Numeric**: log transforms for skewed money/counts, ratios (`debt / income`), binning.\n- **Cyclical time**: encode hour/month via `sin`/`cos` so 23:00 is close to 00:00.\n- **Categorical**: one-hot for low cardinality, frequency/target encoding (inside CV!) for high cardinality.\n- **Time-series**: lag values & rolling means (computed strictly from past rows!).",
    language: "python",
    code: `import numpy as np
df["hour_sin"] = np.sin(2 * np.pi * df["hour"] / 24)
df["hour_cos"] = np.cos(2 * np.pi * df["hour"] / 24)
df["log_amount"] = np.log1p(df["amount"])`,
    useCases: ["Churn, credit scoring, demand forecasting"],
    commonMistakes: ["Using random `train_test_split` on time-series data (must use chronological `TimeSeriesSplit`)"],
    prosCons: {
      pros: ["Boosts linear & tree model accuracy while keeping models interpretable"],
      cons: ["Target encoding without out-of-fold regularization causes severe overfitting"],
    },
    bestPractices: ["Use `TimeSeriesSplit` for temporal data and out-of-fold encoding for high-cardinality categories."],
    exercises: ["Encode day-of-week `[0..6]` using `sin` and `cos` features."],
    revisionNotes: ["Skewed → `log1p`; Cyclical → `sin/cos`; Time-series → past lags + `TimeSeriesSplit`."],
    tags: ["feature-engineering", "time-series", "encoding"],
  },
  {
    id: "ds-jupyter-scipy",
    topic: "python-ds",
    subtopic: "Tooling & Environments",
    level: "basic",
    question: "How should Jupyter Notebooks and SciPy fit into production Data Science workflows?",
    answer:
      "**Jupyter Notebook** excels at interactive EDA, plotting, and hypothesis testing, while **SciPy** supplies optimization (`scipy.optimize`), sparse matrices (`scipy.sparse`), signal processing, and statistical tests (`scipy.stats`). For production, refactor reusable logic out of `.ipynb` cells into tested `.py` modules.",
    language: "python",
    code: `from scipy.optimize import minimize

res = minimize(lambda x: (x[0] - 3.0) ** 2 + (x[1] + 1.0) ** 2, x0=[0.0, 0.0])
print("Optimum:", res.x)`,
    useCases: ["Interactive EDA in Jupyter, numerical optimization & hypothesis tests in SciPy"],
    commonMistakes: ["Running notebook cells out-of-order (hidden state) or deploying raw `.ipynb` scripts to prod"],
    prosCons: {
      pros: ["Fast visual iteration in Jupyter; battle-tested Fortran/C numerical routines in SciPy"],
      cons: ["Notebooks create noisy Git diffs unless outputs are stripped (`nbstripout`)"],
    },
    bestPractices: ["Always 'Restart & Run All' notebooks before sharing and extract production pipelines into `.py` + pytest."],
    exercises: ["Use `scipy.optimize.minimize` to find the minimum of $(x - 5)^2 + 4$."],
    revisionNotes: ["Jupyter for exploration; extract tested `.py` modules for production."],
    tags: ["jupyter", "scipy", "workflow", "python"],
  },
  {
    id: "ds-stats-ab-testing",
    topic: "python-ds",
    subtopic: "Statistics & Probability",
    level: "intermediate",
    mustKnow: true,
    question: "How do you design an A/B test, interpret p-values/confidence intervals, and apply Bayes' theorem?",
    answer:
      "- **Hypothesis testing**: Choose baseline conversion, minimum detectable effect (MDE), $\\alpha = 0.05$, and power $1 - \\beta = 0.80$ *before* running the test to compute sample size.\n- **p-value**: Probability of observing a difference at least as extreme assuming $H_0$ is true (not the probability $H_0$ is true).\n- **Confidence Interval**: 95% CI that excludes 0 (or 1 for ratios) corresponds to $p < 0.05$.\n- **Bayes' Theorem**: $P(A|B) = \\frac{P(B|A)P(A)}{P(B)}$ updates prior belief with observed likelihood.",
    language: "python",
    code: `from scipy import stats

# Two-sample t-test for A/B conversion/revenue
t_stat, p_val = stats.ttest_ind(variant_b, variant_a, equal_var=False)
print(f"t={t_stat:.3f}, p={p_val:.4f}")`,
    useCases: ["Product A/B experiments, medical/fraud base-rate reasoning with Bayes' theorem"],
    commonMistakes: ["Peeking at p-values daily and stopping early (inflates false positive rate)"],
    prosCons: {
      pros: ["Frequentist tests give clear error bounds; Bayesian A/B gives direct P(B > A)"],
      cons: ["Underpowered tests miss real effects; multiple testing requires Bonferroni/FDR correction"],
    },
    bestPractices: ["Pre-register sample size and primary metric; check SRM (Sample Ratio Mismatch) first."],
    exercises: ["Compute required sample size per arm for a 5% -> 6% conversion lift at 80% power."],
    revisionNotes: ["p-value != P(H0|data); never peek without sequential testing; check SRM."],
    tags: ["statistics", "ab-testing", "bayes", "hypothesis-testing"],
  },
  {
    id: "ds-sql-cohort-windows",
    topic: "python-ds",
    subtopic: "Data Wrangling & SQL for DS",
    level: "intermediate",
    mustKnow: true,
    question: "How do you write cohort retention queries with window functions and handle class imbalance?",
    answer:
      "- **Window Functions**: `ROW_NUMBER()`, `LAG()`/`LEAD()`, and `FIRST_VALUE() OVER (PARTITION BY ...)` compute user sequences and retention without self-joins.\n- **Cohort Retention**: Group users by first-seen `cohort_month`, compute `month_offset`, count distinct active users, and divide by month-0 cohort size.\n- **Class Imbalance**: Use stratified splits, class weights (`class_weight='balanced'`), or threshold tuning before reaching for SMOTE.",
    language: "sql",
    code: `WITH cohorts AS (
  SELECT user_id, DATE_TRUNC('month', MIN(event_at)) AS cohort_month
  FROM events GROUP BY user_id
),
activity AS (
  SELECT c.cohort_month,
         EXTRACT(MONTH FROM AGE(DATE_TRUNC('month', e.event_at), c.cohort_month)) AS m_offset,
         COUNT(DISTINCT e.user_id) AS active_users
  FROM events e JOIN cohorts c ON e.user_id = c.user_id
  GROUP BY 1, 2
)
SELECT cohort_month, m_offset,
       ROUND(100.0 * active_users / FIRST_VALUE(active_users) OVER (PARTITION BY cohort_month ORDER BY m_offset), 2) AS retention_pct
FROM activity;`,
    useCases: ["SaaS retention tables, deduplication with ROW_NUMBER() = 1, imbalanced fraud/churn modeling"],
    commonMistakes: ["Applying SMOTE *before* train/validation split (leaks synthetic neighbors into validation)"],
    prosCons: {
      pros: ["CTEs + window functions keep analytical SQL readable and single-pass"],
      cons: ["Oversampling alters predicted probabilities (requires calibration afterward)"],
    },
    bestPractices: ["Use `class_weight='balanced'` + PR-AUC first; calibrate probabilities if thresholded."],
    exercises: ["Write a SQL query using `LAG()` to compute days between consecutive orders per customer."],
    revisionNotes: ["ROW_NUMBER=unique, RANK=gaps, DENSE_RANK=no gaps; resample only inside CV train folds."],
    tags: ["sql", "window-functions", "cohort", "imbalance"],
  },
  {
    id: "ds-ml-trees-clustering",
    topic: "python-ds",
    subtopic: "Supervised & Unsupervised ML",
    level: "intermediate",
    mustKnow: true,
    question: "How do Random Forest, XGBoost/LightGBM, PCA, K-Means, and L1/L2 regularization compare?",
    answer:
      "- **Bagging (Random Forest)**: Deep parallel trees on bootstrap samples reduce **variance**.\n- **Boosting (XGBoost/LightGBM)**: Sequential shallow trees fitting residuals reduce **bias**.\n- **L1 (Lasso) vs L2 (Ridge)**: L1 zeros out weak weights (feature selection); L2 shrinks correlated weights smoothly.\n- **K-Means & PCA**: Always scale features (`StandardScaler`) first because both rely on Euclidean distance / variance.",
    language: "python",
    code: `from sklearn.preprocessing import StandardScaler
from sklearn.decomposition import PCA
from sklearn.cluster import KMeans
from sklearn.pipeline import make_pipeline

pipe = make_pipeline(StandardScaler(), PCA(n_components=0.95), KMeans(n_clusters=4, n_init="auto"))
labels = pipe.fit_predict(X_train)`,
    useCases: ["Tabular prediction (LightGBM/XGBoost), customer segmentation (K-Means + PCA)"],
    commonMistakes: ["Running K-Means or PCA on unscaled features (large-magnitude columns dominate)"],
    prosCons: {
      pros: ["Tree ensembles handle non-linearities and missing values natively"],
      cons: ["Trees cannot extrapolate beyond training target range (unlike linear models)"],
    },
    bestPractices: ["Start with regularized linear/logistic baseline, then benchmark LightGBM/XGBoost."],
    exercises: ["Use Elbow + Silhouette score to pick K in K-Means on scaled customer features."],
    revisionNotes: ["RF=bagging(variance), GBDT=boosting(bias), L1=sparse, L2=shrinkage, scale before PCA/K-Means."],
    tags: ["ml", "xgboost", "random-forest", "pca", "kmeans", "regularization"],
  },
  {
    id: "ds-eval-metrics-leakage",
    topic: "python-ds",
    subtopic: "Model Evaluation & Metrics",
    level: "intermediate",
    mustKnow: true,
    question: "When do you use PR-AUC vs ROC-AUC, and how do you prevent data leakage in cross-validation?",
    answer:
      "- **PR-AUC vs ROC-AUC**: On imbalanced data (e.g., 1% positives), ROC-AUC stays artificially high due to huge True Negatives; **PR-AUC** focuses directly on minority precision/recall.\n- **Regression**: `RMSE` penalizes large outliers; `MAE` is robust to outliers; `R^2` measures variance explained.\n- **Data Leakage**: Never fit scalers, encoders, or target-encodings on the full dataset before splitting. Put all transforms inside a `Pipeline`.",
    language: "python",
    code: `from sklearn.model_selection import StratifiedKFold, cross_val_score
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.linear_model import LogisticRegression

pipe = make_pipeline(StandardScaler(), LogisticRegression(max_iter=1000))
scores = cross_val_score(pipe, X, y, cv=StratifiedKFold(5), scoring="average_precision")
print("Mean PR-AUC:", scores.mean())`,
    useCases: ["Fraud/churn evaluation, time-series `TimeSeriesSplit`, leakage-free CV"],
    commonMistakes: ["Using random K-Fold on time-series data (future leaks into past!)"],
    prosCons: {
      pros: ["`Pipeline` guarantees fold-level isolation for all preprocessing"],
      cons: ["`average_precision` depends on class prevalence, unlike ROC-AUC"],
    },
    bestPractices: ["Use `TimeSeriesSplit` for temporal data and `GroupKFold` when users/sessions repeat."],
    exercises: ["Compute Precision, Recall, F1, and PR-AUC at thresholds 0.3, 0.5, and 0.7."],
    revisionNotes: ["Imbalanced -> PR-AUC; Temporal -> TimeSeriesSplit; Always fit transforms inside Pipeline."],
    tags: ["evaluation", "pr-auc", "roc-auc", "cross-validation", "leakage"],
  },
  {
    id: "ds-dl-transformers-rag",
    topic: "python-ds",
    subtopic: "Deep Learning & NLP / LLMs",
    level: "advanced",
    mustKnow: true,
    question: "How does Transformer self-attention work, and when do you choose Prompting vs RAG vs Fine-Tuning?",
    answer:
      "- **Self-Attention**: $\\text{Attention}(Q,K,V) = \\text{softmax}\\left(\\frac{QK^T}{\\sqrt{d_k}}\\right)V$. Scaling by $\\sqrt{d_k}$ keeps dot-product variance near 1 so softmax gradients don't vanish.\n- **Prompting -> RAG -> Fine-Tuning**: Start with prompting; add **RAG** (embeddings + vector search + reranking) for fresh/private facts with citations; **fine-tune** (LoRA/QLoRA) only for consistent style, format, or domain-specific latency.",
    language: "python",
    code: `import numpy as np

def scaled_dot_product_attention(Q, K, V):
    d_k = Q.shape[-1]
    scores = (Q @ K.T) / np.sqrt(d_k)
    weights = np.exp(scores - scores.max(axis=-1, keepdims=True))
    weights /= weights.sum(axis=-1, keepdims=True)
    return weights @ V`,
    useCases: ["Document Q&A (RAG), structured extraction, LLM evaluation pipelines"],
    commonMistakes: ["Fine-tuning an LLM to memorize frequently changing facts instead of using RAG"],
    prosCons: {
      pros: ["RAG is grounded and updatable without retraining; LoRA fine-tuning cuts inference prompt tokens"],
      cons: ["RAG fails if chunking/retrieval misses the right context (measure Recall@K + Faithfulness)"],
    },
    bestPractices: ["Evaluate RAG separately on Retrieval (Recall@K, MRR) and Generation (Faithfulness, Answer Relevance)."],
    exercises: ["Implement cosine similarity retrieval + top-3 chunk reranking in Python."],
    revisionNotes: ["Scale attention by sqrt(d_k); RAG for knowledge, Fine-tune for style/behavior."],
    tags: ["transformers", "attention", "rag", "llm", "fine-tuning"],
  },
  {
    id: "ds-mlops-drift-serving",
    topic: "python-ds",
    subtopic: "MLOps & System Design",
    level: "advanced",
    mustKnow: true,
    question: "How do Feature Stores, batch vs real-time serving, and Data vs Concept Drift monitoring work?",
    answer:
      "- **Serving**: Use **batch** inference (precomputed table/Redis) when predictions can be cached; use **real-time** REST/gRPC when features depend on live session state.\n- **Feature Store**: Serves identical feature definitions to offline training (point-in-time joins) and online inference to prevent training-serving skew.\n- **Drift**: **Data drift** shifts $P(X)$ (track PSI / KS-test); **Concept drift** shifts $P(Y|X)$ (track delayed ground-truth metrics).",
    language: "python",
    code: `import numpy as np

def psi(expected, actual, bins=10):
    breaks = np.linspace(0, 100, bins + 1)
    e_perc = np.histogram(expected, np.percentile(expected, breaks))[0] / len(expected) + 1e-6
    a_perc = np.histogram(actual, np.percentile(expected, breaks))[0] / len(actual) + 1e-6
    return float(np.sum((a_perc - e_perc) * np.log(a_perc / e_perc)))`,
    useCases: ["Production fraud/rec-sys serving, canary/shadow A/B rollouts, drift alerting"],
    commonMistakes: ["Joining offline training features without point-in-time timestamps (future leakage)"],
    prosCons: {
      pros: ["Shadow deployments validate latency and predictions with zero user risk"],
      cons: ["Real-time feature pipelines add operational complexity vs batch scoring"],
    },
    bestPractices: ["Log model version + feature vector hash on every prediction for reproducibility."],
    exercises: ["Design a real-time fraud scoring architecture with <50ms p99 latency and drift alerts."],
    revisionNotes: ["Batch=cached, Real-time=live; Data drift=P(X), Concept drift=P(Y|X); PSI > 0.2 alerts."],
    tags: ["mlops", "feature-store", "drift", "serving", "system-design"],
  },
];
