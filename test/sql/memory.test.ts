import { MemoryStore } from '../fakes/memory-store';
import { storeContract } from './contract';

storeContract('the in-memory store', () => new MemoryStore());
