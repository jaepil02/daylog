import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 px-6 text-center">
      <p className="text-display-sm font-bold text-primary">404</p>
      <h1 className="text-headline-sm font-semibold text-on-surface">
        페이지를 찾을 수 없습니다
      </h1>
      <p className="text-body-md text-on-surface-variant">
        주소가 잘못되었거나 삭제된 페이지입니다.
      </p>
      <Link
        href="/dashboard"
        className="mt-2 inline-flex h-10 items-center rounded-m3-full bg-primary px-6 text-label-lg text-on-primary"
      >
        대시보드로 이동
      </Link>
    </main>
  );
}
