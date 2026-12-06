import './globals.css';
import './arcade-motion.css';
import ArcadeMotion from './ArcadeMotion';
export const metadata={title:'Quiz Arena',description:'Local quiz practice and arcade-style games'};
export default function Layout({children}){return <html lang="en" suppressHydrationWarning><body>{children}<ArcadeMotion/></body></html>}
