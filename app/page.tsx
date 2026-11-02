import Footer from "@/components/Footer";
import Header from "@/components/Header";
import Hero from "@/components/Hero";
import HowItWorks from "@/components/HowItWorks";
import RulesList from "@/components/RulesList";
import { GITHUB_URL } from "@/lib/site";

const Home = () => {
  return (
    <>
      <Header githubUrl={GITHUB_URL} />
      <main id="main" className="flex-1">
        <Hero />
        <HowItWorks />
        <RulesList />
      </main>
      <Footer />
    </>
  );
};

export default Home;
