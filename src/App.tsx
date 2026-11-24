import { ComponentType, useState } from 'react';
import { PageId } from './types';
import { StoreProvider } from './hooks/useStore';
import Layout from './layouts/Layout';
import Dashboard from './pages/Dashboard';
import MainNode from './pages/MainNode';
import Nodes from './pages/Nodes';
import Tree from './pages/Tree';
import SafeScan from './pages/SafeScan';
import ChannelTest from './pages/ChannelTest';
import SpeedTest from './pages/SpeedTest';
import Reports from './pages/Reports';
import Settings from './pages/Settings';

const PAGES: Record<PageId, ComponentType> = { dashboard: Dashboard, main: MainNode, nodes: Nodes, tree: Tree, safe: SafeScan, test: ChannelTest, speed: SpeedTest, reports: Reports, settings: Settings };

export default function App() {
  const [page, setPage] = useState<PageId>('dashboard');
  const Page = PAGES[page];
  return <StoreProvider><Layout page={page} setPage={setPage}><Page /></Layout></StoreProvider>;
}
