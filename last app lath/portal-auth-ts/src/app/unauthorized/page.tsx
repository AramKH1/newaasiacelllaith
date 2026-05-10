import Link from "next/link";

export default function UnauthorizedPage() {
  return (
    <main>
      <div className="card">
        <h1>Unauthorized</h1>
        <p>You do not have permission to access this page.</p>
        <Link href="/dashboard">Go to dashboard</Link>
      </div>
    </main>
  );
}
