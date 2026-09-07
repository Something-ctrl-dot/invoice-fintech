#!/usr/bin/env python3
import os

transparency_path = os.path.expanduser("~/invoice-fintech/frontend/src/pages/Transparency.jsx")
badge_path = os.path.expanduser("~/invoice-fintech/frontend/src/components/BlockchainAnchorBadge.jsx")

# 1. Fix Transparency.jsx
with open(transparency_path, "r") as f:
    content = f.read()

if "import BlockchainAnchorBadge" not in content:
    content = content.replace(
        "import { Link } from 'react-router-dom';",
        "import { Link } from 'react-router-dom';\nimport BlockchainAnchorBadge from '../components/BlockchainAnchorBadge';"
    )
    print("[OK] Import added")

old_block = """                        <td className="px-4 py-3">
                          <span className="font-mono text-xs text-gray-400 truncate max-w-[120px] inline-block" title={entry.hash}>
                            {entry.hash?.slice(0, 12)}...{entry.hash?.slice(-8)}
                          </span>
                        </td>"""

new_block = """                        <td className="px-4 py-3">
                          <BlockchainAnchorBadge txHash={entry.hash} blockchainAnchored={entry.blockchain_anchored === 1 || entry.blockchain_anchored === true} />
                        </td>"""

if old_block in content:
    content = content.replace(old_block, new_block)
    print("[OK] Hash cell replaced with BlockchainAnchorBadge")
else:
    print("[WARN] Old hash cell not found - checking if already fixed...")
    if "BlockchainAnchorBadge" in content:
        print("[OK] Already contains BlockchainAnchorBadge")
    else:
        print("[ERROR] Could not find expected pattern")

with open(transparency_path, "w") as f:
    f.write(content)

# 2. Write BlockchainAnchorBadge.jsx
badge_code = """import { useState } from 'react';

function BlockchainAnchorBadge({ txHash, blockchainAnchored = false, contractAddress = '0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512' }) {
  const [copied, setCopied] = useState(false);
  if (!txHash) return null;
  const handleCopy = () => {
    navigator.clipboard.writeText(txHash).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); });
  };
  const truncateHash = (hash) => hash.length < 12 ? hash : `${hash.slice(0, 6)}...${hash.slice(-4)}`;
  return (
    <div className="flex flex-col gap-1 mt-1">
      {blockchainAnchored ? (
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-emerald-100 text-emerald-800 border border-emerald-200">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 mr-1.5"></span>
            Anchored on Ethereum
          </span>
          <span className="text-[10px] text-gray-500">Localhost</span>
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-gray-100 text-gray-600 border border-gray-200">
            <span className="w-1.5 h-1.5 rounded-full bg-gray-400 mr-1.5"></span>
            Simulated Ledger
          </span>
          <span className="text-[10px] text-gray-400">Fallback mode</span>
        </div>
      )}
      <div className="flex items-center gap-2 group">
        <code className={`text-xs font-mono px-2 py-1 rounded border ${blockchainAnchored ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-gray-50 border-gray-200 text-gray-600'}`} title={txHash}>
          {truncateHash(txHash)}
        </code>
        <button onClick={handleCopy} className="text-xs text-gray-400 hover:text-gray-600 transition-colors px-1.5 py-0.5 rounded hover:bg-gray-100">{copied ? 'Copied' : 'Copy'}</button>
        {blockchainAnchored && contractAddress && <span className="text-[10px] text-gray-400 ml-1">Contract: {truncateHash(contractAddress)}</span>}
      </div>
    </div>
  );
}

export default BlockchainAnchorBadge;
"""

with open(badge_path, "w") as f:
    f.write(badge_code)

print("[OK] BlockchainAnchorBadge.jsx written")
print("\nDone! Restart frontend: cd ~/invoice-fintech/frontend && npm run dev")