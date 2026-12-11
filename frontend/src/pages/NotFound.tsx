import { Link } from 'react-router-dom'
import { EmptyState } from '../components/ui/primitives'

export default function NotFound() {
  return (
    <EmptyState title="Page not found" hint={<Link to="/dashboard" className="text-ball-300 hover:underline">Back to the dashboard</Link>} />
  )
}
