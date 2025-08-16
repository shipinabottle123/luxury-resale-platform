import { redirect } from 'next/navigation';

export default function HomePage() {
  // For now, redirect to search page
  // In the future, this could be a landing page
  redirect('/search');
}
