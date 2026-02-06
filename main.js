
        // Toggle mobile navigation
        const hamburger = document.querySelector('.hamburger');
        const navItems = document.querySelector('.nav-Items');
        
        hamburger.addEventListener('click', () => {
            navItems.classList.toggle('active');
            hamburger.classList.toggle('active');
        });
        
        // Change navigation style on scroll
        window.addEventListener('scroll', () => {
            const header = document.querySelector('header');
            if (window.scrollY > 50) {
                header.classList.add('scrolled');
            } else {
                header.classList.remove('scrolled');
            }
        });
        
        // Add smooth scrolling for navigation items
        document.querySelectorAll('.nav-item').forEach(item => {
            item.addEventListener('click', () => {
                navItems.classList.remove('active');
                hamburger.classList.remove('active');
            });
        });
        
        // Add animations on scroll
        const observerOptions = {
            root: null,
            rootMargin: '0px',
            threshold: 0.1
        };
        
        const observer = new IntersectionObserver((entries) => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    entry.target.classList.add('animate');
                }
            });
        }, observerOptions);
        
        document.querySelectorAll('section').forEach(section => {
            observer.observe(section);
        });
