'use client'
export default function ErrorPage({ reset }: { reset: () => void }) {
  return <main className="wrap narrow"><div className="card"><h1>This page could not be opened</h1><p>You may not have permission, or something went wrong on our side.</p><button onClick={reset}>Try again</button> <a className="btn plain" href="/app">Home</a></div></main>
}
